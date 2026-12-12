import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { assistantOutputSchema, type AssistantOutput, type ChatTurn } from "./schema";

export type GenerateResult = {
  output: AssistantOutput | null;
  usage: { inputTokens: number; outputTokens: number };
  error?: string;
};

/** Schmale Schnittstelle – weitere Anbieter (z. B. EU-gehostete Modelle) implementieren nur diese Methode. */
export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generate(system: string, history: ChatTurn[]): Promise<GenerateResult>;
}

/** Wandelt den Verlauf in das Messages-Format: Kunde = user, Assistent/Mitarbeiter = assistant. */
export function toAnthropicMessages(history: ChatTurn[]): Anthropic.Beta.BetaMessageParam[] {
  const msgs: Anthropic.Beta.BetaMessageParam[] = [];
  for (const turn of history) {
    const role = turn.role === "customer" ? "user" : "assistant";
    const content = turn.role === "staff" ? `[Antwort eines Mitarbeiters] ${turn.content}` : turn.content;
    const last = msgs[msgs.length - 1];
    if (last && last.role === role && typeof last.content === "string") {
      last.content = `${last.content}\n\n${content}`;
    } else {
      msgs.push({ role, content });
    }
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  return msgs;
}

class AnthropicProvider implements LLMProvider {
  readonly name = "anthropic";
  private client: Anthropic;
  constructor(readonly model: string, apiKey: string, timeoutMs = 45_000, maxRetries = 1) {
    // Kurzer Timeout: Website-Besucher warten nicht minutenlang. Am Telefon noch kürzer (Twilio wartet 15 Sekunden).
    this.client = new Anthropic({ apiKey, timeout: timeoutMs, maxRetries });
  }

  async generate(system: string, history: ChatTurn[]): Promise<GenerateResult> {
    const messages = toAnthropicMessages(history);
    if (!messages.length || messages[messages.length - 1].role !== "user") {
      return { output: null, usage: { inputTokens: 0, outputTokens: 0 }, error: "no_user_message" };
    }
    try {
      const response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 4000,
        system,
        messages,
        output_config: { effort: "low", format: betaZodOutputFormat(assistantOutputSchema) },
        // Serverseitiger Fallback auf ein anderes Modell, falls eine Anfrage abgelehnt wird.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
      if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
        return { output: null, usage, error: response.stop_reason };
      }
      const parsed = assistantOutputSchema.safeParse(response.parsed_output);
      return { output: parsed.success ? parsed.data : null, usage, error: parsed.success ? undefined : "invalid_output" };
    } catch (error) {
      let code = "unknown";
      if (error instanceof Anthropic.RateLimitError) code = "rate_limited";
      else if (error instanceof Anthropic.AuthenticationError) code = "auth";
      else if (error instanceof Anthropic.APIConnectionTimeoutError) code = "timeout";
      else if (error instanceof Anthropic.APIConnectionError) code = "connection";
      else if (error instanceof Anthropic.APIError) code = `api_${error.status}`;
      return { output: null, usage: { inputTokens: 0, outputTokens: 0 }, error: code };
    }
  }
}

/** Liefert den konfigurierten Anbieter oder null, wenn keine KI eingerichtet ist. */
export function getProvider(opts: { timeoutMs?: number; maxRetries?: number } = {}): LLMProvider | null {
  const provider = process.env.AI_PROVIDER ?? "disabled";
  if (provider === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    return new AnthropicProvider(process.env.AI_MODEL || "claude-opus-5-5", process.env.ANTHROPIC_API_KEY, opts.timeoutMs, opts.maxRetries);
  }
  return null;
}
