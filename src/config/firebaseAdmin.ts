import * as admin from "firebase-admin";
import { ServiceAccount } from "firebase-admin";
import serviceAccountJson from "./serviceAccountKey.json";

const serviceAccount = serviceAccountJson as ServiceAccount;

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

export const adminAuth = admin.auth();
export const adminDb = admin.firestore();
