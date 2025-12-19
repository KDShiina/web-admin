"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Send, Bot, User, Sparkles, Loader2 } from "lucide-react";

type ChatMsg = { role: "user" | "bot"; content: string };

export default function AdminChatbotPage() {
  const [history, setHistory] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [history]);

  const send = async () => {
    const prompt = input.trim();
    if (!prompt) return;
    setInput("");
    const next = [...history, { role: "user", content: prompt } as ChatMsg];
    setHistory(next);
    setLoading(true);
    try {
      const res = await fetch("/api/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          history: next.map((m) => ({ role: m.role === "bot" ? "model" : "user", content: m.content })),
          useData: true,
          caps: { maxDocsFetch: 500, maxPerSection: 20, maxTotalChars: 20000 },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const text = (data?.text || "").toString();
      setHistory((h) => [...h, { role: "bot", content: text }]);
    } catch (e: any) {
      setHistory((h) => [...h, { role: "bot", content: e?.message || "Lỗi gọi chatbot" }]);
    } finally {
      setLoading(false);
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="h-screen flex flex-col bg-brand-surface text-brand-ink">
      {/* Chat Container */}
      <div className="flex-1 overflow-hidden flex flex-col max-w-5xl w-full mx-auto px-6 py-6">
        <div className="flex-1 overflow-y-auto space-y-4 pb-4 scrollbar-thin scrollbar-thumb-[var(--brand-border)] scrollbar-track-transparent">
          {history.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center">
              <div className="relative mb-6">
                <div className="absolute inset-0 bg-[var(--brand-action)] rounded-full blur-2xl opacity-15 animate-pulse" />
                <div className="relative bg-[var(--brand-action)] p-6 rounded-full shadow-[0_18px_36px_rgba(13,59,36,0.25)]">
                  <Bot className="w-12 h-12 text-[var(--brand-action-foreground)]" />
                </div>
              </div>
              <h2 className="text-2xl font-semibold text-brand-ink mb-2">Xin chào! Tôi có thể giúp gì cho bạn?</h2>
              <p className="text-brand-muted text-center max-w-md mb-8">
                Đặt câu hỏi về bất kỳ thông tin nào và tôi sẽ tìm kiếm trong cơ sở dữ liệu để trả lời bạn.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl w-full">
                {[
                  "Tóm tắt dữ liệu quan trọng nhất",
                  "Phân tích xu hướng gần đây",
                  "Tìm kiếm thông tin cụ thể",
                  "Giải thích chi tiết về..."
                ].map((suggestion, i) => (
                  <button
                    key={i}
                    onClick={() => setInput(suggestion)}
                    className="text-left p-4 bg-brand-surface rounded-xl border border-brand hover:shadow-md transition-all duration-200 group"
                  >
                    <p className="text-sm text-brand-ink group-hover:text-brand-ink transition-colors">{suggestion}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {history.map((m, idx) => (
                <div key={idx} className={`flex items-start gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
                  {m.role === "bot" && (
                    <div className="flex-shrink-0 mt-1">
                      <div className="bg-[var(--brand-action)] p-2 rounded-lg">
                        <Bot className="w-4 h-4 text-[var(--brand-action-foreground)]" />
                      </div>
                    </div>
                  )}
                  <div
                    className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                      m.role === "bot"
                        ? "bg-brand-surface border border-brand text-brand-ink"
                        : "bg-[var(--brand-action)] text-[var(--brand-action-foreground)] shadow-lg"
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                  </div>
                  {m.role === "user" && (
                    <div className="flex-shrink-0 mt-1">
                      <div className="bg-[var(--brand-action)] p-2 rounded-lg">
                        <User className="w-4 h-4 text-[var(--brand-action-foreground)]" />
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 mt-1">
                    <div className="bg-[var(--brand-action)] p-2 rounded-lg">
                      <Bot className="w-4 h-4 text-[var(--brand-action-foreground)]" />
                    </div>
                  </div>
                  <div className="bg-brand-surface border border-brand rounded-2xl px-4 py-3 shadow-sm">
                    <div className="flex items-center gap-2 text-brand-muted">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="text-sm">Đang suy nghĩ...</span>
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Input Area */}
        <div className="bg-brand-surface rounded-2xl shadow-lg border border-brand p-2">
          <div className="flex items-end gap-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder="Nhập câu hỏi của bạn..."
              disabled={loading}
              className="flex-1 border-0 focus-visible:ring-0 focus-visible:ring-offset-0 text-base resize-none min-h-[44px] bg-brand-surface"
            />
            <Button
              onClick={send}
              disabled={loading || !input.trim()}
              className="px-6 h-11 rounded-xl shadow-md hover:shadow-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ backgroundColor: "var(--brand-action)", color: "var(--brand-action-foreground)" }}
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <Send className="w-5 h-5 mr-1" />
                  Gửi
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
