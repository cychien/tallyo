import { generateVapidKeys } from "../notifications/index.js";

/** Prints a VAPID key pair for Web Push (docs/notifications.md): set both as the app's env or secrets. */
const keys = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}`);
