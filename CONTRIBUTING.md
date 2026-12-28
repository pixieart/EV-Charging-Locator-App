# Contributing

Thanks for your interest in the EV Charging Locator App.

## Development setup

```bash
cd backend
npm ci
npm test
npm run dev

cd ../frontend
npm ci
npx expo start
```

## Guidelines

- Keep changes small and focused.
- Preserve the distinction between simulated, unverified, and verified station data.
- Do not add real payment credentials or replace the simulated payment flow with live money movement without a separate security review.
- Add or update tests for behavioral changes.
- Never commit `.env` files, databases, signing keys, or service-account credentials.
- Run the backend test suite before submitting a change.

## Pull requests

Describe the problem, implementation, and verification performed. Include screenshots for UI changes and note any impact on the API, database schema, or deployment configuration.
