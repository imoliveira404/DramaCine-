# DramaCine+

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://dorama-club.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/a3996bf4-3722-4e4e-8a06-d4d07343ce71).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Lifetime catalog access

Set `SITE_ACCESS_TOKEN` to a random value of 32-128 URL-safe characters in the server environment for full-catalog access. Set `SERIES_ACCESS_TOKENS` to a JSON object mapping series slugs to separate random tokens for individual access. Individual unlock links use `/unlockled?access_token=<SERIES_TOKEN>`; full-catalog links use `/unlock?unlocked=<SITE_ACCESS_TOKEN>`. Set `VITE_CHECKOUT_URL` to the external checkout link.

These are shared, permanent bearer links: anyone who receives a series link can unlock that series, and anyone who receives the full-catalog link can unlock the catalog. Access is not tied to an individual purchase. Changing a token invalidates that link and its cookies.

## Admin access

The admin panel is available at `/admin` and is not linked from the site navigation. Configure `ADMIN_PASSWORD` and a random, URL-safe `ADMIN_SESSION_SECRET` (at least 32 characters) as server-side environment secrets. The local `.env` file is for development only; set both values in the production hosting environment before deploying. Admin sessions use an HttpOnly cookie and expire after eight hours. Change any password shared in chat before production.
