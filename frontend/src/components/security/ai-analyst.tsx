/**
 * AI security analyst (spec item 19, P1) — the ONLY violet-accented surface.
 * Assistive by contract: it cites finding IDs from stored run data, says
 * "I do not have that information in this run" when unsure, and can never
 * change a status, severity or release decision. The UI states this.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowUpRight, Bot, RefreshCcw, Sparkles } from "lucide-react";
import { Drawer } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { CopyButton, DemoTag, Skeleton } from "@/components/ui/feedback";
import { api, isDemoMode } from "@/services";
import { spring } from "@/utils/motion";
import type { ChatMessage } from "@/types";

const SUGGESTED = [
  "Why is this release blocked?",
  "What changed since the last run?",
  "Summarise the OWASP coverage for this scan.",
];

export function AiAnalyst({
  open,
  onOpenChange,
  scanId,
  findingId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  scanId: string | null;
  findingId: string | null;
}) {
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setHistory([]);
      setInput("");
    }
  }, [open, scanId, findingId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [history]);

  const ask = useMutation({
    mutationFn: async (question: string) => {
      const answer = await api.chat(question, { scanId, findingId }, history);
      return { question, answer };
    },
    onSuccess: ({ question, answer }) => {
      const now = new Date().toISOString();
      setHistory((h) => [
        ...h,
        { id: `u-${now}`, role: "user", content: question, createdAt: now, aiGenerated: false, citedFindingIds: [], templateFallback: false },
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
    },
  });

  const send = (text: string) => {
    const q = text.trim();
    if (!q || ask.isPending) return;
    setInput("");
    ask.mutate(q);
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      width="max-w-lg"
      title={
        <span className="flex items-center gap-2 text-ai">
          <Sparkles size={18} aria-hidden /> AI analyst
        </span>
      }
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-2xs text-ink-muted">
            context: {scanId ?? "no scan"} {findingId ? `· ${findingId}` : ""}
          </span>
          {isDemoMode() && <DemoTag />}
        </span>
      }
      footer={
        <form
          className="flex w-full items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about findings, coverage or the decision…"
            aria-label="Ask the AI analyst"
            className="h-9 w-full rounded-[3px] border border-ai/40 bg-surface-1 px-3 text-xs text-ink outline-none placeholder:text-ink-muted/70 focus-visible:border-ai"
          />
          <Button type="submit" variant="ai" loading={ask.isPending} disabled={!input.trim()}>
            Ask
          </Button>
        </form>
      }
    >
      <div className="border-b border-ai/25 bg-ai/10 px-6 py-2.5">
        <p className="text-2xs leading-relaxed text-[#C4B5FD]">
          AI-generated content. The analyst is assistive only: it cannot create findings, change severity, or alter the release decision — those come exclusively from the deterministic engine and policy.
        </p>
      </div>

      <div className="px-6 py-4">
        {history.length === 0 ? (
          <div className="flex flex-col gap-2 pt-1">
            <p className="micro-label mb-1">Suggested questions</p>
            {SUGGESTED.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="group flex items-center justify-between gap-3 rounded-[4px] border border-ai/30 bg-surface-1 px-4 py-3 text-left text-xs text-ink transition-colors hover:border-ai/60"
              >
                {s}
                <ArrowUpRight size={13} className="text-ink-muted transition-colors group-hover:text-ai" aria-hidden />
              </button>
            ))}
          </div>
        ) : (
          <div ref={scrollRef} className="flex max-h-[58vh] flex-col gap-4 overflow-y-auto pr-1">
            {history.map((m) => (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={spring.snappy}
                className={m.role === "user" ? "self-end" : "self-stretch"}
              >
                {m.role === "user" ? (
                  <p className="ml-auto max-w-[85%] rounded-[4px] rounded-br-none border border-hairline bg-surface-2 px-3.5 py-2.5 text-xs leading-relaxed text-ink">{m.content}</p>
                ) : (
                  <div className="max-w-full rounded-[4px] rounded-bl-none border border-ai/30 bg-ai/10 px-3.5 py-3">
                    <div className="mb-1.5 flex items-center gap-2">
                      <Bot size={12} className="text-ai" aria-hidden />
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#C4B5FD]">
                        {m.aiGenerated ? "AI-generated" : "Automated answer (AI unavailable)"}
                      </span>
                      <CopyButton value={m.content} className="ml-auto" />
                    </div>
                    <p className="text-xs leading-relaxed text-ink">{m.content}</p>
                    {m.citedFindingIds.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.citedFindingIds.map((id) => (
                          <Link
                            key={id}
                            to={`/app/findings?finding=${id}`}
                            className="rounded-[3px] border border-ai/40 bg-ai/15 px-1.5 py-0.5 font-mono text-[10px] text-[#C4B5FD] transition-colors hover:bg-ai/25"
                          >
                            {id}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            ))}
            {ask.isPending && (
              <div className="flex flex-col gap-2 rounded-[4px] border border-ai/30 bg-ai/10 px-3.5 py-3">
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            )}
          </div>
        )}

        {ask.isError ? (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-[4px] border border-critical/30 bg-critical/5 px-3 py-2.5">
            <p className="text-2xs text-ink">The analyst request failed. Nothing was fabricated.</p>
            <Button size="sm" variant="secondary" onClick={() => ask.reset()}>
              <RefreshCcw size={12} aria-hidden /> Retry
            </Button>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
