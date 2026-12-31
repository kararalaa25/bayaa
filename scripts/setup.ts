/** Makes a .env for this computer, with the private keys the app needs already generated. */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateVAPIDKeys } from 'web-push';

if (existsSync('.env')) {
  console.log('.env is already here, so nothing was changed.');
} else {
  const secret = () => randomBytes(32).toString('base64url');
  const vapid = generateVAPIDKeys();
  const values: Record<string, string> = {
    APP_SECRET: secret(),
    CRON_SECRET: secret(),
    IG_VERIFY_TOKEN: secret(),
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
  };
  const text = readFileSync('.env.example', 'utf8').replace(/^([A-Z_]+)=.*$/gm, (line, key) =>
    values[key] ? `${key}=${values[key]}` : line,
  );
  writeFileSync('.env', text, { mode: 0o600 });
  console.log('Created .env with new private keys. Add an AI key to it when you want real AI replies.');
}
