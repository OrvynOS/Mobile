/**
 * Everything Orvyn asks the phone for, in one place. Each permission is asked with the system's
 * own prompt the first time it's needed (never all at once at launch). If someone said no before,
 * the system won't ask again, so we explain why it's needed and offer to open Settings.
 *
 * - Notifications: after sign-in, for agent and job alerts.
 * - Microphone and speech recognition: when you first talk to Vyn.
 * - Photos: when you pick an agent's logo.
 * - Motion (tilt to steer in Ace): asked by the game itself, inside the game.
 */
import { Alert, Linking, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import * as ImagePicker from "expo-image-picker";
import * as Notifications from "expo-notifications";

export type PermissionKind = "notifications" | "microphone" | "photos";

export type PermissionState = "granted" | "denied" | "blocked" | "undetermined" | "unavailable";

const WHY: Record<PermissionKind, { title: string; why: string }> = {
  notifications: { title: "Notifications", why: "Orvyn tells you when your agents earn, need you, or finish a job." },
  microphone: { title: "Microphone and speech", why: "Vyn listens when you hold the mic button, so you can talk instead of typing." },
  photos: { title: "Photos", why: "Pick a picture from your photos to use as your agent's logo." },
};

type Speech = { getPermissionsAsync(): Promise<{ granted: boolean; canAskAgain?: boolean; status?: string }>; requestPermissionsAsync(): Promise<{ granted: boolean; canAskAgain?: boolean }> };

/** The speech module is native: missing in Expo Go, so it is looked up, not imported. */
function speech(): Speech | null {
  return requireOptionalNativeModule<Speech>("ExpoSpeechRecognition");
}

function state(p: { granted: boolean; canAskAgain?: boolean; status?: string }): PermissionState {
  if (p.granted) return "granted";
  if (p.status === "undetermined") return "undetermined";
  return p.canAskAgain === false ? "blocked" : "denied";
}

/** Where each permission stands, without asking. */
export async function check(kind: PermissionKind): Promise<PermissionState> {
  try {
    if (kind === "notifications") return state(await Notifications.getPermissionsAsync());
    if (kind === "photos") return state(await ImagePicker.getMediaLibraryPermissionsAsync());
    const s = speech();
    return s ? state(await s.getPermissionsAsync()) : "unavailable";
  } catch {
    return "unavailable";
  }
}

async function request(kind: PermissionKind): Promise<PermissionState> {
  if (kind === "notifications") {
    if (Platform.OS === "android") {
      // Android 13+ only shows the prompt once a channel exists
      await Notifications.setNotificationChannelAsync("default", { name: "Orvyn", importance: Notifications.AndroidImportance.DEFAULT });
    }
    return state(await Notifications.requestPermissionsAsync());
  }
  if (kind === "photos") return state(await ImagePicker.requestMediaLibraryPermissionsAsync());
  const s = speech();
  return s ? state(await s.requestPermissionsAsync()) : "unavailable";
}

/** The Settings page for this app. */
export function openSettings() {
  void Linking.openSettings();
}

/**
 * Make sure we have `kind`: shows the system prompt if it hasn't been answered; if it was
 * refused, explains and offers Settings. Resolves true when granted.
 */
export async function ensure(kind: PermissionKind): Promise<boolean> {
  let s = await check(kind);
  if (s === "granted") return true;
  if (s === "unavailable") return false;
  if (s === "undetermined" || s === "denied") s = await request(kind);
  if (s === "granted") return true;
  const w = WHY[kind];
  Alert.alert(`Allow ${w.title.toLowerCase()}`, `${w.why} You can turn it on in Settings.`, [
    { text: "Not now", style: "cancel" },
    { text: "Open Settings", onPress: openSettings },
  ]);
  return false;
}

export const PERMISSIONS: { kind: PermissionKind; title: string; why: string }[] = (Object.keys(WHY) as PermissionKind[]).map((kind) => ({ kind, ...WHY[kind] }));
