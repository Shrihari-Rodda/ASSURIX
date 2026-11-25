import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Bot, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "@/services";
import { Skeleton } from "@/components/ui/feedback";
import type { ChatAnswer } from "@/types";

const CHIPS = [
  "Why is this a NO-GO?",
  "What should we fix first?",
  "What changed since the last run?",
];

export function AiInsight({ scanId }: { scanId: string | null }) {
  const [selectedPrompt, setSelectedPrompt] = useState<string | null>(null);
  const [answer, setAnswer] = useState<ChatAnswer | null>(null);

  const ask = useMutation({
    mutationFn: (question: string) => api.chat(question, { scanId, findingId: null }, []),
    onSuccess: (data) => setAnswer(data),
  });

  if (!scanId) return null;

  const handleAsk = (q: string) => {
    setSelectedPrompt(q);
    ask.mutate(q);
  };

  return (
    <section
      className="glass-card rounded-2xl p-6 border-t-4 border-t-ai bg-gradient-to-b from-purple-50/40 via-white/85 to-white/95 dark:from-purple-950/20 dark:to-surface-1 border border-purple-200/80 dark:border-purple-900/30 shadow-[0_8px_24px_-4px_rgba(139,92,246,0.12)]"
      aria-label="Ask AI why"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-ai" aria-hidden />
          <h3 className="font-display text-sm font-semibold text-ink">Ask AI why</h3>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
          <ShieldCheck size={12} className="text-success" aria-hidden />
          Decision computed by deterministic rules. No AI involved.
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {CHIPS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => handleAsk(q)}
            disabled={ask.isPending}
            className="rounded-full border border-ai/35 bg-ai/10 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ai/60 hover:bg-ai/20 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {ask.isPending && (
        <div className="mt-4 space-y-2 rounded-lg border border-ai/20 bg-surface-1 p-4">
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      )}

      {ask.isError && (
        <p className="mt-4 rounded-lg border border-critical/30 bg-critical/5 px-4 py-3 text-2xs text-ink">
          Unable to load answer for &ldquo;{selectedPrompt}&rdquo;.
        </p>
      )}

      {answer && !ask.isPending && (
        <div className="mt-4 rounded-lg border border-ai/30 bg-surface-1 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-semibold text-ink-muted">{selectedPrompt}</span>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-ai">
              <Bot size={11} aria-hidden />
              {answer.aiGenerated ? "AI-generated" : "Automated answer (AI unavailable)"}
            </span>
          </div>
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-ink">{answer.content}</p>
          {answer.citedFindingIds.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {answer.citedFindingIds.map((fid) => (
                <Link
                  key={fid}
                  to={`/app/findings?finding=${fid}`}
                  className="rounded-[3px] border border-ai/40 bg-ai/15 px-1.5 py-0.5 font-mono text-[10px] text-ai hover:bg-ai/25"
                >
                  {fid}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
