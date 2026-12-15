<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Brevo contact synchronization lives in `src/lib/brevo.server.ts` and runs only after the local waitlist insert; provider failures are logged and never reject a locally saved signup.
- Read `BREVO_API_KEY` only inside server handlers and pass it to the Brevo helper; never expose it through browser modules or `VITE_*` variables.
