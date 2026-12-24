import React from "react";
import {
  AssistantRuntimeProvider,
  ThreadPrimitive as Thread,
  ComposerPrimitive as Composer,
  MessagePrimitive as Message,
  ActionBarPrimitive as Actions,
  useAuiState,
  useExternalStoreRuntime,
  type ThreadMessageLike,
} from "@assistant-ui/react";
import {
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  UsersRound,
  MessagesSquare,
  AtSign,
  MessageCircle,
} from "lucide-react";
import { actorFaces, getColyseusRoom } from "./game/Game";
import { useDictation } from "./Dictation";

type Line = { sender: string; text: string };
const convertMessage = ({ sender, text }: Line): ThreadMessageLike => ({
  role: sender === "User" ? "user" : "assistant",
  content: text,
  metadata: { custom: { sender } },
});
export const portraits = actorFaces;
export function Portrait({ name }: { name: string }) {
  const src = portraits.get(name);
  return src ? (
    <img className="portrait" src={src} alt="" />
  ) : (
    <span className="portrait">{name[0]}</span>
  );
}
export function useOfficeChat(messages: Line[], live: boolean) {
  return useExternalStoreRuntime<Line>({
    messages,
    convertMessage,
    isDisabled: !live,
    onNew: async (m) => {
      const part = m.content[0];
      if (part?.type === "text" && part.text.trim() && live)
        getColyseusRoom()?.send("chat", { text: part.text.trim() });
    },
  });
}
function LineView() {
  const sender = useAuiState((s) => String(s.message.metadata.custom.sender));
  const mine = sender === "User";
  const copied = useAuiState((s) => s.message.isCopied);
  return (
    <Message.Root className={mine ? "line mine" : "line"}>
      {!mine && <Portrait name={sender} />}
      <div className="line-body">
        {!mine && <b>{sender}</b>}
        <div className="words">
          <Message.Parts />
        </div>
        <Actions.Root className="actions">
          <Actions.Copy aria-label="Copy message">
            {copied ? <Check /> : <Copy />}
          </Actions.Copy>
        </Actions.Root>
      </div>
    </Message.Root>
  );
}
export function OfficeChat({
  runtime,
  preview,
  writing,
  live,
  round,
  gather,
  names,
}: {
  runtime: ReturnType<typeof useOfficeChat>;
  preview?: Line;
  writing: string[];
  live: boolean;
  round: boolean;
  gather: () => void;
  names: string[];
}) {
  const dictation = useDictation((text) => {
    const composer = runtime.thread.composer;
    const draft = composer.getState().text;
    const spacer = draft && !/\s$/.test(draft) ? " " : "";
    composer.setText((draft + spacer + text).slice(0, 1500));
  }, live);
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread.Root className="thread">
        <Thread.Viewport className="transcript">
          <Thread.Empty>
            <div className="welcome">
              <MessageCircle size={26} />
              <strong>Talk to your team</strong>
              <span>Ask everyone or mention a teammate.</span>
            </div>
          </Thread.Empty>
          <Thread.Messages components={{ Message: LineView }} />
          {preview?.text ? (
            <div className="line">
              <Portrait name={preview.sender} />
              <div className="line-body">
                <b>{preview.sender}</b>
                <div className="words">{preview.text}</div>
              </div>
            </div>
          ) : (
            writing.length > 0 && (
              <small role="status">
                {writing.join(", ")} {writing.length === 1 ? "is" : "are"}{" "}
                writing…
              </small>
            )
          )}
        </Thread.Viewport>
        <div className="chat-foot">
          <Thread.ScrollToBottom className="jump" aria-label="Latest messages">
            <ArrowDown />
          </Thread.ScrollToBottom>
          <div className="shortcuts">
            <button type="button" disabled={!live} onClick={gather}>
              <UsersRound />
              Gather in meeting room
            </button>
            <button
              type="button"
              disabled={!live || !round}
              onClick={() => getColyseusRoom()?.send("step")}
            >
              <MessagesSquare />
              Run a round
            </button>
          </div>
          <Composer.Root className="composer">
            <Composer.Input
              aria-label="Message"
              placeholder="Message the team…"
              maxLength={1500}
              maxRows={7}
              disabled={!live}
              onKeyDownCapture={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing)
                  dictation.cancel();
              }}
            />
            {dictation.status && (
              <small className="dictation-status" role="status">{dictation.status}</small>
            )}
            <div>
              <details className="mentions">
                <summary aria-label="Mention teammate">
                  <AtSign />
                  Mention
                </summary>
                <div>
                  {names.map((name) => (
                    <button
                      type="button"
                      key={name}
                      onClick={(e) => {
                        const composer = runtime.thread.composer;
                        composer.setText(
                          (
                            composer.getState().text.trimEnd() +
                            " @" +
                            name +
                            " "
                          ).trimStart(),
                        );
                        e.currentTarget.closest("details")!.open = false;
                        e.currentTarget
                          .closest("form")
                          ?.querySelector("textarea")
                          ?.focus();
                      }}
                    >
                      <Portrait name={name} />
                      {name}
                    </button>
                  ))}
                </div>
              </details>
              {dictation.button}
              <Composer.Send aria-label="Send" onClickCapture={dictation.cancel}>
                <ArrowUp />
              </Composer.Send>
            </div>
          </Composer.Root>
        </div>
      </Thread.Root>
    </AssistantRuntimeProvider>
  );
}
