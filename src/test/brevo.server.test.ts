import { afterEach, describe, expect, it, vi } from "vitest";
import { syncWaitlistContactToBrevo } from "@/lib/brevo.server";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("syncWaitlistContactToBrevo", () => {
  it("updates an existing contact and adds it to Vivily Waitlist", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ lists: [{ id: 42, name: "Vivily Waitlist" }] }), {
        status: 200,
      }),
    );
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.spyOn(console, "info").mockImplementation(() => undefined);

    await expect(syncWaitlistContactToBrevo("persona@example.com", "test-key")).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const contactCall = fetchMock.mock.calls[1];
    expect(contactCall).toBeDefined();
    if (!contactCall) throw new Error("Missing Brevo contact request");
    expect(contactCall[0]).toBe("https://api.brevo.com/v3/contacts");
    expect(JSON.parse(String(contactCall[1]?.body))).toEqual({
      email: "persona@example.com",
      listIds: [42],
      updateEnabled: true,
    });
  });

  it("creates the named list when it does not exist", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ lists: [] }), { status: 200 }));
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ folders: [{ id: 7, name: "Contacts" }] }), { status: 200 }),
    );
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 43 }), { status: 201 }));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 900 }), { status: 201 }));
    vi.spyOn(console, "info").mockImplementation(() => undefined);

    await expect(syncWaitlistContactToBrevo("persona@example.com", "test-key")).resolves.toBe(true);

    const createListCall = fetchMock.mock.calls[2];
    expect(createListCall).toBeDefined();
    if (!createListCall) throw new Error("Missing Brevo list request");
    expect(JSON.parse(String(createListCall[1]?.body))).toEqual({
      name: "Vivily Waitlist",
      folderId: 7,
    });
  });

  it("absorbs a Brevo outage so the local signup can still succeed", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ message: "Service unavailable" }), { status: 503 }),
    );
    const errorMock = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(syncWaitlistContactToBrevo("persona@example.com", "test-key")).resolves.toBe(
      false,
    );
    expect(errorMock).toHaveBeenCalled();
  });
});
