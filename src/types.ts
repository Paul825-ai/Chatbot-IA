export type PlanId = 'gratuit' | 'premium' | 'professionnel';
export type BillingCycle = 'monthly' | 'annual';
export type ModelId = 'gemini-3.5-flash-lite' | 'gemini-helium' | 'gemini-helium-thinking';
export type ThemeMode = 'light' | 'dark';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf' | 'document' | 'text';
  /** Base64 data (without data URL prefix) for images/PDFs; never stored in Firestore */
  base64Data?: string;
  /** Preview data URL strictly for local thumbnail rendering of images */
  previewUrl?: string;
  /** Extracted text content for .docx or text/code files */
  extractedText?: string;
}

export interface Citation {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  modelId: string;
  attachmentNames?: string[];
  /** Ephemeral local attachments for the active session */
  localAttachments?: Attachment[];
  citations?: Citation[];
  createdAt: number;
  isStreaming?: boolean;
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  modelId: ModelId;
  useWebSearch: boolean;
  language: string;
  messageCount: number;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  theme: ThemeMode;
  preferredModel: ModelId;
  defaultLanguage: string;
  systemPrompt: string;
  plan: PlanId;
  billingCycle: BillingCycle;
  monthlyMessageCount: number;
  monthlyResetKey: string;
}

export interface ModelDefinition {
  id: ModelId;
  label: string;
  shortLabel: string;
  description: string;
  minPlan: PlanId;
  apiModel: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  speedLabel: string;
}
