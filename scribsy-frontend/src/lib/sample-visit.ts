import type { SOAPNote } from "@/types";

export interface TranscriptLine {
  time?: string;
  speaker?: string;
  text: string;
}

const diagnosis =
  "This is a lateral ankle sprain. The Ottawa ankle rules are negative.";
const instructions =
  "Rest, ice, compression and elevation. Anti-inflammatory medication as tolerated and an ankle brace. Come back if you can’t bear weight or it hasn’t improved in one to two weeks.";
const closing = { time: "04:12", speaker: "Clinician" };

export const SAMPLE_DETAIL = {
  source: {
    time: "00:34",
    speaker: "Patient",
    text: "No, it’s just sore on the outside.",
  },
  sentence: "The outside of the right ankle is sore.",
};

// The sample uses curated links, including two excerpts from the same turn.
// Build the full transcript from the same lines so the citations stay in sync.
export const SAMPLE_SOURCES = {
  subjective: [
    {
      time: "00:15",
      speaker: "Patient",
      text: "I rolled my right ankle playing basketball Saturday. It’s swollen and hurts to walk on.",
    },
    {
      time: "00:31",
      speaker: "Clinician",
      text: "Any numbness or tingling in the foot?",
    },
    SAMPLE_DETAIL.source,
  ],
  objective: [
    {
      time: "02:47",
      speaker: "Clinician",
      text: "Tender over the lateral ligament. No tenderness at the malleolus or the fifth metatarsal.",
    },
  ],
  assessment: [{ ...closing, text: diagnosis }],
  plan: [{ ...closing, text: instructions }],
} satisfies Record<keyof SOAPNote, TranscriptLine[]>;

export const SAMPLE_TRANSCRIPT = [
  { time: "00:12", speaker: "Clinician", text: "What brings you in?" },
  ...SAMPLE_SOURCES.subjective,
  ...SAMPLE_SOURCES.objective,
  { ...closing, text: `${diagnosis} ${instructions}` },
] satisfies TranscriptLine[];

export const SAMPLE_SOAP: SOAPNote = {
  subjective:
    "Rolled the right ankle playing basketball on Saturday. Reports swelling and pain when walking. Denies numbness or tingling.",
  objective:
    "Tenderness over the lateral ligament. No tenderness at the malleoli or the fifth metatarsal.",
  assessment: "Right lateral ankle sprain. Ottawa ankle rules negative.",
  plan: "Rest, ice, compression and elevation. Ankle brace and anti-inflammatory medication as tolerated. Return if unable to bear weight or if symptoms do not improve in 1–2 weeks.",
};

export const SOAP_SECTIONS = [
  { key: "subjective", letter: "S", title: "Subjective" },
  { key: "objective", letter: "O", title: "Objective" },
  { key: "assessment", letter: "A", title: "Assessment" },
  { key: "plan", letter: "P", title: "Plan" },
] as const;
