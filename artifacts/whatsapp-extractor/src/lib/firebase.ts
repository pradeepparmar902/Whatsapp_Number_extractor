import { initializeApp, getApps } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  type User,
} from "firebase/auth";

// ---------------------------------------------------------------------------
// 🔑 Firebase Project: whatsappnumberextractor
// ---------------------------------------------------------------------------
const firebaseConfig = {
  apiKey:            "AIzaSyCEm9MCx1QW3EOwdVIUo6QI6kPbZVZoKTw",
  authDomain:        "whatsappnumberextractor.firebaseapp.com",
  projectId:         "whatsappnumberextractor",
  storageBucket:     "whatsappnumberextractor.firebasestorage.app",
  messagingSenderId: "810868473538",
  appId:             "1:810868473538:web:04410354dc96e6c748c55b",
  measurementId:     "G-RR27CWGH2D",
};

// Prevent duplicate initialization in HMR / dev mode
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const auth = getAuth(app);

// Analytics (browser-only – skip in Electron's Node context)
if (typeof window !== "undefined") {
  try { getAnalytics(app); } catch (_) { /* not available in Electron renderer */ }
}

// ---------------------------------------------------------------------------
// 🔑 Auth helper wrappers — callers get plain { success, error } shapes
// ---------------------------------------------------------------------------

export async function registerUser(email: string, password: string) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    return { success: true, user: cred.user };
  } catch (err: any) {
    return { success: false, error: friendlyError(err.code) };
  }
}

export async function loginUser(email: string, password: string) {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return { success: true, user: cred.user };
  } catch (err: any) {
    return { success: false, error: friendlyError(err.code) };
  }
}

export async function resetPassword(email: string) {
  try {
    await sendPasswordResetEmail(auth, email);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: friendlyError(err.code) };
  }
}

export async function logoutUser() {
  await signOut(auth);
}

export function onAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

// ---------------------------------------------------------------------------
// 🔄 Firebase error code → human-readable message
// ---------------------------------------------------------------------------
function friendlyError(code: string): string {
  const messages: Record<string, string> = {
    "auth/email-already-in-use":    "This email is already registered. Please sign in instead.",
    "auth/invalid-email":           "Please enter a valid email address.",
    "auth/weak-password":           "Password must be at least 6 characters long.",
    "auth/user-not-found":          "No account found with this email. Please register first.",
    "auth/wrong-password":          "Incorrect password. Please check and try again.",
    "auth/too-many-requests":       "Too many failed attempts. Please try again later.",
    "auth/network-request-failed":  "Network error. Please check your internet connection.",
    "auth/invalid-credential":      "Invalid email or password. Please check your details.",
  };
  return messages[code] ?? `Authentication error (${code}). Please try again.`;
}
