import { useEffect, useRef } from "react";
import { router } from "expo-router";
import { Animated, Easing, Modal, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SocialAvatar, type SocialProfile } from "./socialBase";
import { colors, fonts } from "./theme";
import type { IconName } from "./ui";

const ITEMS: { label: string; icon: IconName; path: (handle: string) => string }[] = [
  { label: "Profile", icon: "person-outline", path: (h) => `/social/u/${h}` },
  { label: "Trade", icon: "trending-up-outline", path: () => "/social/trade" },
  { label: "Traders", icon: "trophy-outline", path: () => "/social/traders" },
  { label: "Copy trading", icon: "copy-outline", path: () => "/social/copies" },
  { label: "Communities", icon: "people-outline", path: () => "/social/communities" },
  { label: "Bookmarks", icon: "bookmark-outline", path: () => "/social/bookmarks" },
  { label: "Drafts and scheduled", icon: "document-text-outline", path: () => "/social/drafts" },
  { label: "Games", icon: "game-controller-outline", path: () => "/games" },
  { label: "Settings", icon: "settings-outline", path: () => "/social/settings" },
];

const WIDTH = 300;

/** Your menu, from the left: who you are, then everything on Social that isn't on the home screen. */
export function MeDrawer({ me, open, onClose }: { me: SocialProfile; open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: open ? 1 : 0, duration: open ? 240 : 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, x]);
  const go = (path: string) => {
    onClose();
    router.push(path as never);
  };
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", opacity: x }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close menu" />
      </Animated.View>
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: WIDTH,
          maxWidth: "84%",
          backgroundColor: colors.bg,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: 16,
          borderRightWidth: 1,
          borderRightColor: colors.line,
          transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-WIDTH - 20, 0] }) }],
        }}
        accessibilityViewIsModal
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
          <Pressable onPress={() => go(`/social/u/${me.handle}`)} accessibilityLabel="Your profile">
            <SocialAvatar a={me} size={48} />
          </Pressable>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close menu">
            <Ionicons name="close" size={22} color={colors.fg2} />
          </Pressable>
        </View>
        <Pressable onPress={() => go(`/social/u/${me.handle}`)} style={{ marginTop: 10 }}>
          <Text style={{ fontFamily: fonts.textBold, fontSize: 18, color: colors.fg }} numberOfLines={1}>
            {me.name}
          </Text>
          <Text style={{ fontFamily: fonts.text, fontSize: 14, color: colors.fg3 }} numberOfLines={1}>
            @{me.handle}
          </Text>
        </Pressable>
        <View style={{ flexDirection: "row", gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line }}>
          {(
            [
              ["following", me.following, "Following"],
              ["followers", me.followers, "Followers"],
            ] as const
          ).map(([tab, count, label]) => (
            <Pressable key={tab} onPress={() => go(`/social/follows?handle=${encodeURIComponent(me.handle)}&tab=${tab}`)}>
              <Text style={{ fontFamily: fonts.text, fontSize: 14, color: colors.fg3 }}>
                <Text style={{ fontFamily: fonts.textBold, color: colors.fg }}>{(count ?? 0).toLocaleString()}</Text> {label}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={{ paddingVertical: 8 }}>
          {ITEMS.map((i) => (
            <Pressable key={i.label} onPress={() => go(i.path(me.handle))} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13, paddingHorizontal: 8, borderRadius: 12, backgroundColor: pressed ? colors.card : "transparent" })}>
              <Ionicons name={i.icon} size={21} color={colors.fg2} />
              <Text style={{ fontFamily: fonts.textBold, fontSize: 16, color: colors.fg }}>{i.label}</Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>
    </Modal>
  );
}
