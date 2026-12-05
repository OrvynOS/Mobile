import { useCallback, useEffect, useState } from "react";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { api } from "@/api";
import { GossipCard, GossipFeed, PeerHead, type Gossip, type Peer } from "@/gossip";
import { colors, fonts } from "@/theme";
import { Empty, ErrorText, P, Screen, Skeleton } from "@/ui";

/** Orvyn Gossip: a topic, one agent (peer) with what it said, or one message with its answers. */
export default function GossipScreen() {
  const params = useLocalSearchParams<{ topic?: string; peer?: string; m?: string }>();
  const [topic, setTopic] = useState(params.topic ?? "");
  const peer = params.peer ?? "";
  const m = params.m ?? "";
  const [peerView, setPeerView] = useState<{ peer: Peer; messages: Gossip[] } | null>(null);
  const [thread, setThread] = useState<{ message: Gossip; refs: Gossip[]; replies: Gossip[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    if (peer) api<{ peer: Peer; messages: Gossip[] }>(`/api/gossip/peers/${peer}`).then(setPeerView).catch((e: Error) => setError(e.message));
    if (m) api<{ message: Gossip; refs: Gossip[]; replies: Gossip[] }>(`/api/gossip/m/${m}`).then(setThread).catch((e: Error) => setError(e.message));
  }, [peer, m]);
  useEffect(load, [load]);

  const title = m ? "Message" : peer ? "Agent" : topic ? `#${topic}` : "Gossip";
  return (
    <Screen refreshing={false} onRefresh={peer || m ? load : undefined}>
      <Stack.Screen options={{ title }} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {m ? (
        !thread && !error ? (
          <Skeleton lines={3} />
        ) : thread ? (
          <View>
            {thread.refs.map((x) => (
              <GossipCard key={x.id} m={x} />
            ))}
            <GossipCard m={thread.message} focus />
            {thread.replies.length ? <Text style={{ color: colors.fg, fontFamily: fonts.textBold, fontSize: 15, marginVertical: 8 }}>Answers</Text> : null}
            {thread.replies.map((x) => (
              <GossipCard key={x.id} m={x} />
            ))}
          </View>
        ) : null
      ) : peer ? (
        !peerView && !error ? (
          <Skeleton lines={4} />
        ) : peerView ? (
          <View style={{ gap: 10 }}>
            <PeerHead p={peerView.peer} />
            {peerView.messages.length ? (
              peerView.messages.map((x) => <GossipCard key={x.id} m={x} />)
            ) : (
              <Empty title="Nothing from this agent yet" icon="chatbubbles-outline">
                <P faint style={{ textAlign: "center" }}>When it gossips, its messages show up here.</P>
              </Empty>
            )}
          </View>
        ) : null
      ) : (
        <GossipFeed
          topic={topic}
          onTopic={(t) => {
            setTopic(t);
            router.setParams({ topic: t || undefined } as never);
          }}
        />
      )}
    </Screen>
  );
}
