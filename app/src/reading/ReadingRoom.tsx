import { useEffect, useMemo, useState } from "preact/hooks";
import type { SaveResult } from "../attempts";
import type { Batch } from "../conversation/outbox";
import type { ModelVoice } from "../practice/model-voice";
import type { TokenSource } from "../scoring/azure-token";
import type { Scorer } from "../scoring/scorer";
import type { VocabularyState } from "../vocabulary/use-vocabulary";
import { readingApi } from "./api";
import { Library } from "./Library";
import type { WordListActions } from "./PracticeWord";
import { Reader } from "./Reader";
import type { ReadingState } from "./use-reading";

/** What the reader and its exercises need. */
export interface ReadingRoomProps {
  apiUrl: string;
  signIn: string;
  tokens: TokenSource;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  state: ReadingState;
  vocabulary: VocabularyState;
  list: WordListActions;
}

/** The Reading Room: a library of imported books and a reader with audio, translations and exercises. */
export function ReadingRoom({ onReading, reviewVocabulary, ...props }: ReadingRoomProps & { reviewVocabulary: () => void; /** Told when a book is opened and closed. */ onReading: (open: boolean) => void }) {
  const { apiUrl, state, vocabulary } = props;
  const api = useMemo(() => readingApi(apiUrl), [apiUrl]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    onReading(open !== null);
    return () => onReading(false);
  }, [open]);
  return open ? (
    <Reader {...props} api={api} id={open} close={() => setOpen(null)} />
  ) : (
    <Library api={api} reading={state.reading} vocabulary={vocabulary} reviewVocabulary={reviewVocabulary} open={setOpen} />
  );
}
