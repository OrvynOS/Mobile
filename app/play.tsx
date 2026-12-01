import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api";
import { APP_URL } from "@/config";
import { colors, fonts } from "@/theme";

/**
 * Ace, Kizuna and Orvyn TCG in the app. The games are the web versions in a full-screen web view, opened
 * already signed in: the app asks Orvyn for a one-time code, and the page trades it for a pass that
 * only opens the games.
 * Ace turns sideways; the card games stay upright. Links that leave Orvyn open in the browser.
 */
export default function Play() {
  const { game } = useLocalSearchParams<{ game: string }>();
  const id = game === "kizuna" || game === "tcg" ? game : "ace";
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<{ code: string }>("/api/auth/handoff", { method: "POST" })
      .then((r) => setCode(r.code))
      .catch((e) => setError((e as Error).message));
  }, [id]);

  const host = APP_URL.replace(/^https?:\/\//, "");
  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false, orientation: id === "ace" ? "landscape" : "portrait", animation: "fade", gestureEnabled: false }} />
      <StatusBar hidden />
      {code && (
        <WebView
          // the code goes in a header: a link can't carry one, so it can't sign anyone in
          source={{ uri: `${APP_URL}/api/auth/handoff?next=${encodeURIComponent(`/games/${id}`)}`, headers: { "x-orvyn-handoff": code } }}
          style={styles.web}
          onLoadEnd={() => setLoading(false)}
          onError={(e) => setError(e.nativeEvent.description || "Couldn't load the game.")}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsBackForwardNavigationGestures={false}
          bounces={false}
          overScrollMode="never"
          setSupportMultipleWindows={false}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          // stakes are paid from the Orvyn wallet inside the page; anything else leaves for the browser
          onShouldStartLoadWithRequest={(req) => {
            const u = req.url;
            const h = /^https?:\/\/([^/?#]+)/.exec(u)?.[1] ?? "";
            if (u.startsWith("about:") || u.startsWith("blob:") || h === host || h === "privy.io" || h.endsWith(".privy.io")) return true;
            void Linking.openURL(u);
            return false;
          }}
        />
      )}
      {(loading || error) && (
        <View style={styles.center} pointerEvents={error ? "auto" : "none"}>
          {error ? (
            <>
              <Text style={styles.error}>{error}</Text>
              <Pressable onPress={() => router.back()} style={styles.btn}>
                <Text style={styles.btnText}>Back</Text>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.loading}>{`Loading ${{ ace: "Ace", kizuna: "Kizuna", tcg: "Orvyn TCG" }[id]}…`}</Text>
            </>
          )}
        </View>
      )}
      <Pressable onPress={() => router.back()} accessibilityLabel="Close the game" hitSlop={12} style={[styles.close, { top: Math.max(insets.top, 6) }]}>
        <Ionicons name="close" size={18} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  web: { flex: 1, backgroundColor: "#000" },
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#000", padding: 24 },
  loading: { color: "rgba(255,255,255,0.7)", fontFamily: fonts.textMedium, fontSize: 14 },
  error: { color: "#ff8c7a", fontFamily: fonts.textMedium, fontSize: 15, textAlign: "center" },
  btn: { backgroundColor: colors.accent, paddingHorizontal: 20, height: 40, borderRadius: 999, justifyContent: "center" },
  btnText: { color: colors.onAccent, fontFamily: fonts.displaySemi, fontSize: 14 },
  close: { position: "absolute", alignSelf: "center", width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
});
