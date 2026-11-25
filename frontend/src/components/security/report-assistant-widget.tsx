import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Bot, Mic, Sparkles, X } from "lucide-react";
import { HandoffBeam, createSimulatedVoice, type BeamPhase } from "@/components/ui/handoff-beam";
import { Skeleton } from "@/components/ui/feedback";
import { api } from "@/services";
import { cn } from "@/utils/cn";
import type { ChatMessage } from "@/types";

const voiceLevel = createSimulatedVoice(11);

const REPORT_PROMPTS = [
  "Summarize the findings in this report.",
  "Why is this release blocked?",
  "What should we fix first?",
];

export function ReportAssistantWidget({ scanId }: { scanId: string | null }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<BeamPhase>("idle");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHistory([]);
    setInput("");
    setPhase("idle");
  }, [scanId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [history, open]);

  const ask = useMutation({
    mutationFn: async (question: string) => {
      const answer = await api.chat(question, { scanId, findingId: null }, history);
      return { question, answer };
    },
    onMutate: () => {
      setPhase("thinking");
    },
    onSuccess: ({ question, answer }) => {
      const now = new Date().toISOString();
      setHistory((h) => [
        ...h,
        {
          id: `u-${now}`,
          role: "user",
          content: question,
          createdAt: now,
          aiGenerated: false,
          citedFindingIds: [],
          templateFallback: false,
        },
        {
          id: `a-${now}`,
          role: "assistant",
          content: answer.content,
          createdAt: now,
          aiGenerated: answer.aiGenerated,
          citedFindingIds: answer.citedFindingIds,
          templateFallback: answer.templateFallback,
        },
      ]);
      setPhase("speaking");
      window.setTimeout(() => setPhase("idle"), 2200);
    },
    onError: () => {
      setPhase("idle");
    },
  });

  if (!scanId) return null;

  const send = (text: string) => {
    const q = text.trim();
    if (!q || ask.isPending) return;
    setInput("");
    ask.mutate(q);
  };

  return (
    <div className="no-print fixed bottom-6 right-6 z-40">
      <AnimatePresence mode="wait">
        {!open ? (
          <motion.button
            key="launcher"
            type="button"
            aria-label="Open AI report assistant"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.8, opacity: 0 }}
            whileHover={{ scale: 1.07 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => setOpen(true)}
            className="flex h-13 w-13 items-center justify-center rounded-full border border-ai/50 bg-[#121212] text-white shadow-[0_10px_28px_rgba(236,92,19,0.35)] transition-colors hover:border-[#ec5c13]"
          >
            <Sparkles size={20} className="text-[#ff8a3d]" aria-hidden />
          </motion.button>
        ) : (
          <motion.div
            key="chatbox"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            className="flex w-[min(430px,calc(100vw-32px))] flex-col overflow-hidden rounded-[28px] border border-[#2a2a2e] bg-[#121212] text-[#ededed] shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Sparkles size={15} className="text-[#ff8a3d]" aria-hidden />
                <span className="font-display text-xs font-semibold text-white">AI Report Assistant</span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/70">
                  {scanId}
                </span>
              </div>
              <button
                type="button"
                aria-label="Close AI report assistant"
                onClick={() => setOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X size={14} aria-hidden />
              </button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="max-h-72 min-h-[180px] space-y-3 overflow-y-auto px-4 py-3.5">
              {history.length === 0 ? (
                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-white/50">
                    Ask about this VAPT report
                  </p>
                  {REPORT_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => send(q)}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left text-xs text-white/85 transition-colors hover:border-[#ec5c13]/60 hover:bg-white/[0.08]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              ) : (
                history.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      "rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed",
                      m.role === "user"
                        ? "ml-8 bg-white/10 text-white"
                        : "mr-4 border border-white/10 bg-white/[0.04] text-white/90",
                    )}
                  >
                    {m.role === "assistant" && (
                      <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#ff8a3d]">
                        <Bot size={11} aria-hidden />
                        <span>{m.aiGenerated ? "AI-generated" : "Automated answer (AI unavailable)"}</span>
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {m.citedFindingIds.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.citedFindingIds.map((fid) => (
                          <Link
                            key={fid}
                            to={`/app/findings?finding=${fid}`}
                            className="rounded border border-[#ec5c13]/40 bg-[#ec5c13]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#ffb36b] hover:bg-[#ec5c13]/25"
                          >
                            {fid}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}

              {ask.isPending && (
                <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                  <Skeleton className="h-3 w-3/4 bg-white/10" />
                  <Skeleton className="h-3 w-1/2 bg-white/10" />
                </div>
              )}

              {ask.isError && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-2xs text-red-200">
                  Unable to reach the assistant for this report.
                </p>
              )}
            </div>

            {/* HandoffBeam Composer */}
            <div className="p-2.5 pt-1">
              <HandoffBeam
                phase={phase}
                level={voiceLevel}
                palette="ember"
                tone="dark"
                attract={!ask.isPending && !input.trim() && phase === "idle"}
                className="w-full shadow-[0_14px_20px_-6px_rgba(0,0,0,0.45)]"
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(input);
                  }}
                  className="flex h-14 w-full items-center gap-2 rounded-[32px] border border-[#232323] bg-[#18181b] py-2 pr-2 pl-4 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-inset has-[input:focus-visible]:ring-[#ec5c13]"
                >
                  <input
                    aria-label="Ask about this report"
                    placeholder="Ask anything about this report"
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      if (phase !== "thinking") {
                        setPhase(e.target.value.trim() ? "listening" : "idle");
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent text-xs text-[#ededed] outline-none placeholder:text-[#ededed]/50"
                  />
                  <button
                    type="button"
                    aria-label="Toggle listening"
                    onClick={() => setPhase((p) => (p === "listening" ? "idle" : "listening"))}
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full border border-[#232323] bg-[#202020] text-[#ededed]/75 transition active:scale-[0.97]",
                      phase === "listening" && "border-[#ec5c13]/60 text-[#ff8a3d]",
                    )}
                  >
                    <Mic size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="submit"
                    aria-label="Send"
                    disabled={!input.trim() || ask.isPending}
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-[#202020] text-[#ededed]/80 transition hover:bg-[#ec5c13] hover:text-white active:scale-[0.97] disabled:opacity-40"
                  >
                    <ArrowUp size={15} aria-hidden="true" />
                  </button>
                </form>
              </HandoffBeam>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
