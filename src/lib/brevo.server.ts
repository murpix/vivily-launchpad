const BREVO_API_BASE_URL = "https://api.brevo.com/v3";
const WAITLIST_LIST_NAME = "Vivily Waitlist";
const BREVO_REQUEST_TIMEOUT_MS = 8_000;
const BREVO_PAGE_SIZE = 50;

type BrevoList = {
  id: number;
  name: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseId(payload: unknown): number {
  if (!isRecord(payload) || typeof payload["id"] !== "number") {
    throw new Error("Brevo returned an invalid object ID.");
  }
  return payload["id"];
}

function parseLists(payload: unknown): BrevoList[] {
  if (!isRecord(payload) || !Array.isArray(payload["lists"])) {
    throw new Error("Brevo returned an invalid lists response.");
  }

  return payload["lists"].map((item) => {
    if (!isRecord(item) || typeof item["id"] !== "number" || typeof item["name"] !== "string") {
      throw new Error("Brevo returned an invalid list entry.");
    }
    return { id: item["id"], name: item["name"] };
  });
}

function parseFirstFolderId(payload: unknown): number | null {
  if (!isRecord(payload) || !Array.isArray(payload["folders"])) {
    throw new Error("Brevo returned an invalid folders response.");
  }

  const firstFolder: unknown = payload["folders"][0];
  if (firstFolder === undefined) return null;
  if (!isRecord(firstFolder) || typeof firstFolder["id"] !== "number") {
    throw new Error("Brevo returned an invalid folder entry.");
  }
  return firstFolder["id"];
}

async function brevoRequest(
  apiKey: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const response = await fetch(`${BREVO_API_BASE_URL}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      "api-key": apiKey,
      "content-type": "application/json",
      ...init.headers,
    },
    signal: init.signal ?? AbortSignal.timeout(BREVO_REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text();
    console.error(`[Brevo] ${init.method ?? "GET"} ${path} failed [${response.status}]: ${body}`);
    throw new Error(`Brevo request failed with status ${response.status}.`);
  }

  return response;
}

async function findWaitlistListId(apiKey: string): Promise<number | null> {
  let offset = 0;

  while (true) {
    const response = await brevoRequest(
      apiKey,
      `/contacts/lists?limit=${BREVO_PAGE_SIZE}&offset=${offset}`,
    );
    const lists = parseLists(await response.json());
    const waitlist = lists.find((list) => list.name === WAITLIST_LIST_NAME);
    if (waitlist) return waitlist.id;
    if (lists.length < BREVO_PAGE_SIZE) return null;
    offset += BREVO_PAGE_SIZE;
  }
}

async function getOrCreateFolderId(apiKey: string): Promise<number> {
  const response = await brevoRequest(apiKey, "/contacts/folders?limit=1&offset=0");
  const existingFolderId = parseFirstFolderId(await response.json());
  if (existingFolderId !== null) return existingFolderId;

  const createResponse = await brevoRequest(apiKey, "/contacts/folders", {
    method: "POST",
    body: JSON.stringify({ name: "Vivily" }),
  });
  return parseId(await createResponse.json());
}

async function createWaitlistList(apiKey: string): Promise<number> {
  const folderId = await getOrCreateFolderId(apiKey);
  const response = await brevoRequest(apiKey, "/contacts/lists", {
    method: "POST",
    body: JSON.stringify({ name: WAITLIST_LIST_NAME, folderId }),
  });
  return parseId(await response.json());
}

/**
 * Adds a contact without ever rejecting an already-existing Brevo contact.
 * This function deliberately absorbs provider failures: the local database
 * remains the source of truth and a temporary Brevo outage must not lose signups.
 */
export async function syncWaitlistContactToBrevo(
  email: string,
  apiKey: string | undefined,
): Promise<boolean> {
  if (!apiKey) {
    console.error("[Brevo] BREVO_API_KEY is not configured; the local signup was preserved.");
    return false;
  }

  try {
    const listId = (await findWaitlistListId(apiKey)) ?? (await createWaitlistList(apiKey));
    const response = await brevoRequest(apiKey, "/contacts", {
      method: "POST",
      body: JSON.stringify({
        email,
        listIds: [listId],
        updateEnabled: true,
      }),
    });

    if (response.status !== 201 && response.status !== 204) {
      throw new Error(`Brevo returned an unexpected contact status ${response.status}.`);
    }

    console.info(
      `[Brevo] Contact ${response.status === 201 ? "created" : "updated"} and added to "${WAITLIST_LIST_NAME}".`,
    );
    return true;
  } catch (error) {
    console.error(
      "[Brevo] Waitlist synchronization failed; the local signup was preserved.",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}
