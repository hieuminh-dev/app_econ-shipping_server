import admin from "firebase-admin";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

// Load biến môi trường từ .env
dotenv.config();

const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
  ? path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
  : path.resolve(process.cwd(), "src/config/firebaseServiceAccountKey.json");

if (!fs.existsSync(serviceAccountPath)) {
  throw new Error(`Firebase service account file not found: ${serviceAccountPath}`);
}

const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));

const databaseURL = process.env.FIREBASE_DATABASE_URL ||
  "https://ghtk-1e511-default-rtdb.firebaseio.com";

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL,
});

const auth = admin.auth();
const db = admin.database();

export { db, auth };
export default admin;
