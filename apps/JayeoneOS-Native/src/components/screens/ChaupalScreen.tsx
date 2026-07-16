"use client";
/**
 * ChaupalScreen — Kisan Chaupal anonymized P2P feed (Tab: 💬)
 * Drop into: apps/JayeoneOS-Native/components/screens/ChaupalScreen.tsx
 */
import { Plus, ThumbsUp, MessageCircle, FlaskConical, Hand } from "lucide-react";
import { PhoneShell, StatusBar, PhoneBody } from "../ui/PhoneShell";
import { AppHeader } from "../ui/AppHeader";
import { BottomNav } from "../ui/BottomNav";
import { FloatingMic } from "../ui/FloatingMic";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { ShieldBadge } from "../ui/Badge";
import type {
  ChaupalPost,
  Cluster,
  Farmer,
  MandalAlert,
  TabKey,
} from "../../lib/types";
import { cn, cropEmoji, relativeTime } from "../../lib/utils";

interface ChaupalScreenProps {
  farmer: Farmer;
  cluster: Cluster;
  posts: ChaupalPost[];
  mandalAlert?: MandalAlert;
  onNavigate: (tab: TabKey) => void;
  onShareUpdate?: () => void;
  onLabCheck?: (postId: string) => void;
}

const FILTER_CHIPS = ["ALL", "🍅 Tomatoes", "🌱 Red Gram", "🌶️ Chilli", "🟡 Turmeric"];

export function ChaupalScreen({
  farmer,
  cluster,
  posts,
  mandalAlert,
  onNavigate,
  onShareUpdate,
  onLabCheck,
}: ChaupalScreenProps) {
  return (
    <PhoneShell>
      <StatusBar />
      <AppHeader
        farmer={farmer}
        cluster={cluster}
        avatarEmoji="💬"
        hideWeather
      />
      <PhoneBody>
        {/* Filter chips */}
        <div className="no-scrollbar mb-2.5 flex gap-1 overflow-x-auto">
          {FILTER_CHIPS.map((chip, i) => (
            <span
              key={chip}
              className={cn(
                "whitespace-nowrap rounded-pill px-2.5 py-1.5 text-[10px] font-bold",
                i === 0
                  ? "bg-emerald text-white"
                  : "border border-border bg-white text-ink-muted"
              )}
            >
              {chip}
            </span>
          ))}
        </div>

        {/* Mandal-level local alert */}
        {mandalAlert && (
          <div className="mb-2.5 rounded-[10px] border border-l-4 border-l-alert-red border-[#F5B7B1] bg-alert-redLight p-3">
            <div className="mb-1 flex items-center gap-1 text-[9px] font-extrabold uppercase text-alert-red">
              🚨 Local Alert · Verified
            </div>
            <div className="text-[11px] text-[#7B241C]">
              <b>{mandalAlert.affectedFarmersCount} farmers</b> in your Mandal reported{" "}
              <b>{mandalAlert.issue}</b> on {mandalAlert.crop.toLowerCase()} this week.
              Consider preventive Agnihastra spray.
            </div>
          </div>
        )}

        {/* Posts */}
        {posts.map((post) => (
          <Card key={post.id}>
            <div className="mb-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold text-ink">
                  {post.farmerAnonId}
                </div>
                <div className="text-[9px] text-ink-muted">
                  {cluster.name} · {relativeTime(post.createdAt)}
                </div>
              </div>
              <ShieldBadge />
            </div>
            <div className="mb-1.5 text-[11px] leading-[1.4] text-ink">
              <b>Issue:</b> &ldquo;{post.issue}&rdquo;
            </div>
            <div className="mb-2 rounded-md bg-emerald-light p-1.5 text-[11px] leading-[1.4] text-emerald-dark">
              <b>Remedy:</b> &ldquo;{post.remedy}&rdquo;
            </div>
            <div className="flex gap-3">
              <button className="flex items-center gap-1 text-[10px] font-semibold text-ink-muted">
                <ThumbsUp className="h-3 w-3" /> {post.upvotes}
              </button>
              <button className="flex items-center gap-1 text-[10px] font-semibold text-ink-muted">
                <MessageCircle className="h-3 w-3" /> {post.commentCount}
              </button>
              <button
                onClick={() => onLabCheck?.(post.id)}
                className="flex items-center gap-1 text-[10px] font-semibold text-ink-muted"
              >
                <FlaskConical className="h-3 w-3" /> Lab Check
              </button>
              <button className="flex items-center gap-1 text-[10px] font-semibold text-ink-muted">
                <Hand className="h-3 w-3" />
              </button>
            </div>
          </Card>
        ))}

        <Button variant="ghost" block className="mt-2" onClick={onShareUpdate}>
          <Plus className="h-3 w-3" /> Share an Update
        </Button>
      </PhoneBody>

      <FloatingMic onPress={() => console.log("mic pressed")} />
      <BottomNav active="chaupal" onChange={onNavigate} />
    </PhoneShell>
  );
}
