import { useEffect, useState } from "react";
import { Stack, router } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api, uploadFile } from "@/api";
import { ensure } from "@/permissions";
import { SocialAvatar, type SocialStatus } from "@/social";
import { colors, fonts } from "@/theme";
import { Button, Card, ErrorText, Field, Screen, Skeleton, success } from "@/ui";
import { useApi } from "@/useApi";

/** Your Social profile: photo, name and bio. The @username is your linked name and can't change here. */
export default function EditProfile() {
  const me = useApi<SocialStatus>("/api/social/me");
  const p = me.data?.member ? me.data.profile : null;
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState<{ uri: string; id?: string } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (p) {
      setName(p.name);
      setBio(p.bio);
    }
  }, [p?.handle]); // eslint-disable-line react-hooks/exhaustive-deps

  async function pick() {
    setError(null);
    if (!(await ensure("photos"))) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (res.canceled || !res.assets?.[0]) return;
    try {
      const ctx = ImageManipulator.manipulate(res.assets[0].uri);
      ctx.resize({ width: 512, height: 512 });
      const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
      setAvatar({ uri: out.uri });
      const r = await uploadFile<{ id: string }>("/api/social/media", out.uri, "image/jpeg");
      setAvatar({ uri: out.uri, id: r.id });
    } catch (e) {
      setAvatar(undefined);
      setError((e as Error).message);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/social/me", { method: "PATCH", body: { name, bio, ...(avatar === undefined ? {} : { avatar: avatar?.id ?? "" }) } });
      success();
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const uploading = avatar != null && !avatar.id;
  return (
    <Screen>
      <Stack.Screen options={{ title: "Edit profile" }} />
      {me.error && <ErrorText>{me.error}</ErrorText>}
      {!p && !me.error && <Skeleton lines={2} />}
      {p && (
        <Card style={{ gap: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Pressable onPress={pick} accessibilityLabel="Change photo">
              <SocialAvatar a={{ ...p, avatar: avatar === undefined ? p.avatar : avatar?.uri ?? null }} size={72} />
              <View style={{ position: "absolute", right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.inverse, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.card }}>
                {uploading ? <ActivityIndicator size="small" color={colors.onInverse} /> : <Ionicons name="camera" size={13} color={colors.onInverse} />}
              </View>
            </Pressable>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ color: colors.fg3, fontFamily: fonts.text, fontSize: 13 }}>@{p.handle}</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button title="Change photo" kind="secondary" small onPress={pick} />
                {(avatar === undefined ? p.avatar : avatar) ? <Button title="Remove" kind="secondary" small onPress={() => setAvatar(null)} /> : null}
              </View>
            </View>
          </View>
          <Field label="Name" value={name} onChangeText={setName} maxLength={50} />
          <Field label="Bio" value={bio} onChangeText={setBio} maxLength={300} multiline hint={`${300 - [...bio].length} left`} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title="Save" kind="primary" loading={busy} disabled={uploading || !name.trim()} onPress={save} />
        </Card>
      )}
    </Screen>
  );
}
