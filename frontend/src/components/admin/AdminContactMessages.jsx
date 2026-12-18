import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, Mail, MessageSquareText, RefreshCw, RotateCcw } from "lucide-react";
import {
  getAdminContactMessages,
  replyToAdminContactMessage,
  updateAdminContactMessageStatus,
} from "../../services/adminService";

const PAGE_SIZE = 30;

const formatReceivedAt = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
};

function AdminContactMessages() {
  const [messages, setMessages] = useState([]);
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);
  const [replying, setReplying] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [replyNotice, setReplyNotice] = useState("");
  const [error, setError] = useState("");

  const loadMessages = useCallback(async (nextOffset = 0, append = false) => {
    try {
      const { data } = await getAdminContactMessages({ limit: PAGE_SIZE, offset: nextOffset });
      const nextMessages = data.messages || [];
      setError("");
      setMessages((current) => append ? [...current, ...nextMessages] : nextMessages);
      setHasMore(nextMessages.length === PAGE_SIZE);
      setOffset(nextOffset + nextMessages.length);
      setSelectedMessage((current) => {
        if (!current) return current;
        return nextMessages.find((message) => message.id === current.id) || current;
      });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load contact messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getAdminContactMessages({ limit: PAGE_SIZE, offset: 0 })
      .then(({ data }) => {
        if (!active) return;
        const nextMessages = data.messages || [];
        setError("");
        setMessages(nextMessages);
        setHasMore(nextMessages.length === PAGE_SIZE);
        setOffset(nextMessages.length);
        setSelectedMessage((current) => {
          if (!current) return current;
          return nextMessages.find((message) => message.id === current.id) || current;
        });
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || "Unable to load contact messages.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredMessages = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return messages;
    return messages.filter((message) =>
      [message.full_name, message.email, message.subject, message.message]
        .some((value) => String(value || "").toLowerCase().includes(query)));
  }, [messages, search]);

  const updateStatus = async (message, status) => {
    setProcessingId(message.id);
    setError("");
    try {
      const { data } = await updateAdminContactMessageStatus(message.id, status);
      const updatedMessage = data.contactMessage;
      setMessages((current) => current.map((item) => item.id === updatedMessage.id ? updatedMessage : item));
      setSelectedMessage(updatedMessage);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update this message.");
    } finally {
      setProcessingId(null);
    }
  };

  const openMessage = (message) => {
    setSelectedMessage(message);
    setReplying(false);
    setReplyDraft("");
    setReplyError("");
    setReplyNotice("");
    if (message.status === "new") updateStatus(message, "read");
  };

  const handleReplySubmit = async (event) => {
    event.preventDefault();
    const message = replyDraft.trim();
    if (!message) {
      setReplyError("Write a reply before sending.");
      return;
    }
    if (message.length > 5000) {
      setReplyError("Replies must be 5000 characters or fewer.");
      return;
    }

    setSendingReply(true);
    setReplyError("");
    setReplyNotice("");
    try {
      const { data } = await replyToAdminContactMessage(selectedMessage.id, message);
      if (!data.sent) throw new Error(data.message || "Reply email could not be sent.");
      if (data.contactMessage) {
        setMessages((current) => current.map((item) => item.id === data.contactMessage.id ? data.contactMessage : item));
        setSelectedMessage(data.contactMessage);
      }
      setReplying(false);
      setReplyDraft("");
      setReplyNotice({
        type: data.statusUpdated === false ? "warning" : "success",
        message: data.message || "Reply email sent successfully.",
      });
    } catch (requestError) {
      setReplyError(requestError.response?.data?.message || requestError.message || "Reply email could not be sent.");
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <section className="mt-8">
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <MessageSquareText className="h-7 w-7 text-sky-600" />
            <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">Messages</h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">Manage messages submitted through the public Contact page.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadMessages();
          }}
          disabled={loading}
          className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </header>
      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {error}
        </p>
      )}

      <section className="flex min-h-[580px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:flex-row" aria-label="Contact messages">
        <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 md:w-80 md:border-b-0 md:border-r">
          <div className="border-b border-slate-200 p-4">
            <label>
              <span className="sr-only">Search contact messages</span>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search messages..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-sky-500"
              />
            </label>
          </div>
          <div className="max-h-64 overflow-y-auto md:max-h-[560px]" aria-label="Contact message list">
            {loading && messages.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Loading messages...</p>
            ) : filteredMessages.length ? filteredMessages.map((message) => (
                <button
                  key={message.id}
                  type="button"
                  onClick={() => openMessage(message)}
                  aria-current={selectedMessage?.id === message.id ? "true" : undefined}
                  className={`w-full border-b border-slate-100 border-l-4 p-4 text-left transition ${
                    selectedMessage?.id === message.id
                      ? "border-l-sky-500 bg-sky-50/50"
                      : "border-l-transparent hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700">
                      {(message.full_name || "U").charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm text-slate-900 ${message.status === "new" ? "font-black" : "font-bold"}`}>
                        {message.full_name}
                      </p>
                      <p className="truncate text-xs text-slate-500">{message.subject}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-[11px] text-slate-400">{formatReceivedAt(message.created_at)}</span>
                      {message.status === "new" && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">New</span>
                      )}
                    </div>
                  </div>
                </button>
              )) : (
                !error && (
                  <div className="p-8 text-center">
                    <h2 className="text-sm font-bold text-slate-800">
                      {search ? "No messages found." : "No messages yet."}
                    </h2>
                    {search && <p className="mt-2 text-xs text-slate-500">Try searching with a different term.</p>}
                  </div>
                )
              )}
          </div>
          {hasMore && !search && (
            <div className="border-t border-slate-100 p-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  loadMessages(offset, true);
                }}
                disabled={loading}
                className="rounded-lg px-4 py-2 text-sm font-bold text-sky-700 hover:bg-sky-50 disabled:opacity-60"
              >
                Load older messages
              </button>
            </div>
          )}
        </aside>

        {selectedMessage ? (
          <article className="flex min-h-[320px] min-w-0 flex-1 flex-col p-5 sm:p-6">
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="break-words text-lg font-bold text-slate-900">{selectedMessage.full_name}</h2>
                <a href={`mailto:${selectedMessage.email}`} className="mt-1 inline-block break-all text-sm text-sky-700 hover:underline">
                  {selectedMessage.email}
                </a>
                <p className="mt-2 text-sm font-semibold text-slate-700">{selectedMessage.subject}</p>
                <p className="mt-1 text-xs text-slate-400">Received {formatReceivedAt(selectedMessage.created_at)}</p>
              </div>
              <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold capitalize ${
                selectedMessage.status === "new" ? "bg-sky-100 text-sky-700" : "bg-slate-100 text-slate-600"
              }`}>
                {selectedMessage.status}
              </span>
            </div>
            <p className="flex-1 whitespace-pre-wrap break-words py-5 text-sm leading-6 text-slate-700">
              {selectedMessage.message}
            </p>
            <div className="border-t border-slate-200 pt-4">
              {replying ? (
                <form onSubmit={handleReplySubmit} className="space-y-3">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <label htmlFor="contact-message-reply" className="text-sm font-bold text-slate-800">
                      Reply to {selectedMessage.full_name}
                    </label>
                    <span className="break-all text-xs text-slate-500">{selectedMessage.email}</span>
                  </div>
                  <textarea
                    id="contact-message-reply"
                    value={replyDraft}
                    onChange={(event) => {
                      setReplyDraft(event.target.value);
                      setReplyError("");
                    }}
                    rows={5}
                    maxLength={5000}
                    required
                    placeholder="Write your reply..."
                    className="w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm leading-6 text-slate-800 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                  />
                  {replyError && <p role="alert" className="text-sm font-semibold text-rose-600">{replyError}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">{replyDraft.length}/5000</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReplying(false);
                          setReplyError("");
                        }}
                        disabled={sendingReply}
                        className="min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={sendingReply || !replyDraft.trim()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
                      >
                        <Mail className="h-4 w-4" />
                        {sendingReply ? "Sending..." : "Send reply"}
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReplying(true);
                      setReplyError("");
                      setReplyNotice("");
                    }}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-sky-700"
                  >
                    <Mail className="h-4 w-4" />
                    Reply by email
                  </button>
                  {selectedMessage.status === "archived" ? (
                    <button
                      type="button"
                      onClick={() => updateStatus(selectedMessage, "read")}
                      disabled={processingId === selectedMessage.id}
                      className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Restore to inbox
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateStatus(selectedMessage, "archived")}
                      disabled={processingId === selectedMessage.id}
                      className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Archive className="h-4 w-4" />
                      Archive
                    </button>
                  )}
                </div>
              )}
              {replyNotice && (
                <p
                  role="status"
                  className={`mt-3 text-sm font-semibold ${replyNotice.type === "warning" ? "text-amber-700" : "text-emerald-700"}`}
                >
                  {replyNotice.message}
                </p>
              )}
            </div>
          </article>
        ) : (
          <div className="flex min-h-[320px] min-w-0 flex-1 items-center justify-center p-8 text-center text-sm text-slate-500">
            Select a message to view details.
          </div>
        )}
      </section>
    </section>
  );
}

export default AdminContactMessages;
