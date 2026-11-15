# auth

Local accounts: the backend-neutral `AuthApi` contract. Each craft
injects the implementation backed by its system store; `App` gates the
whole UI on it when present. The login/create page itself lives with
the other pages (`src/pages/AuthPage.tsx`) so it shares their styles.
