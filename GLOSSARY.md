# Pronunciation trainer

Language of a personal tool for advanced (B2/C1) Polish speakers of English to train intelligible pronunciation and to audit their skills.

## Learner and goal

**Learner**:
The person practising English in the tool. For now the only **Learner** is the owner (Łukasz).

**Intelligibility**:
The goal of pronunciation training: speech that is easy to understand, free of typical Polish errors. Imitating a particular accent is not the goal.

## Assessment

**Skills Audit**:
A periodic assessment of the **Learner**'s pronunciation, speaking, listening, reading, writing, grammar and vocabulary, ending in a result and a learning plan.
_Avoid_: skills check (confuses with Claude skills), test

**Placement Test**:
The part of the **Skills Audit** that sets a CEFR level for each skill. The first **Skills Audit** serves as the entry **Placement Test**.

**Pronunciation Diagnosis**:
A recording of the **Diagnostic Passage**, a **Fresh Passage**, words from the **Word List** and a short free response, from which the **Error Profile** is created or updated. Part of every **Skills Audit**, and repeated every 4 weeks between audits.

**Diagnostic Passage**:
A fixed, versioned text read aloud, in which every **Error Catalogue** item appears several times. Changing it starts a new **Baseline**.

**Fresh Passage**:
A short text, new at every **Pronunciation Diagnosis** and never repeated; it checks that progress is not just familiarity with the **Diagnostic Passage**.

**Baseline**:
The results of the first two **Pronunciation Diagnoses** on different days (counted again from the first one after the **Diagnostic Passage** changes) that later ones are compared with; the difference between them sets what change counts as noise.

**Effectiveness Criterion**:
The condition which, when met after 3 and 6 months, shows that the tool improves the **Learner**'s **Intelligibility**.

**Indicative Measure**:
A score for an area the engine does not measure reliably (e.g. word stress, intonation); shown to the **Learner** but left out of the hard progress metrics.

## Errors and targets

**Error Catalogue**:
An ordered list of typical pronunciation errors of Polish speakers (sounds, word stress, rhythm and weak forms, connected speech, intonation), prioritised by impact on **Intelligibility**.

**Error Profile**:
The subset of the **Error Catalogue** that the **Learner** actually makes, with how often each error occurs.

**Target**:
One error from the **Error Profile** that the **Learner** is currently working on. Two or three are active at once.
_Avoid_: lesson (the programme is not linear)

**Exercise Ladder**:
The sequence of exercise types a **Target** climbs: minimal pairs, reading aloud, shadowing, free response. The **Target** moves up a rung on reaching a score threshold.

**Consolidating Target**:
A **Target** that has climbed the whole **Exercise Ladder** and left the active ones; it returns in **Target Checks** at growing intervals.

**Mastered Target**:
A **Consolidating Target** that passed all scheduled **Target Checks**; still checked now and then, and a failed check moves it back to consolidating.

**Target Check**:
A short in-session check of a **Consolidating Target** or **Mastered Target**; a weak score moves the **Target** back.
_Avoid_: confusing it with a **Pronunciation Diagnosis**, which covers the whole **Error Catalogue**

**Return Check**:
A **Target Check** of an active **Target** on its own rung, on the first day back after more than 7 days off; a weak score moves the **Target** back one rung.

## Grammar

**Grammar Catalogue**:
An ordered list of typical grammar errors of Polish speakers at B2/C1, prioritised by impact on clarity × frequency.
_Avoid_: confusing it with the **Error Catalogue**, which is about pronunciation

**Grammar Profile**:
The subset of the **Grammar Catalogue** that the **Learner** actually gets wrong in free speech, written answers and the **Grammar Check**, with how often.

**Grammar Check**:
A short set of closed questions taken once, when grammar practice starts, for a first **Grammar Profile**.
_Avoid_: grammar test; confusing it with a **Target Check**

**Grammar Target**:
One error from the **Grammar Profile** that the **Learner** is currently working on; one or two are active at once, next to the pronunciation **Targets**. It follows the same cycle (consolidating, mastered, **Target Checks**).

**Grammar Ladder**:
The sequence of exercise types a **Grammar Target** climbs: recognise (pick the form), correct or transform in writing, say the sentence aloud, use it in free response. A rung is passed at 80% correct in two consecutive sessions.

**Item Pattern**:
A description, stored with a **Grammar Catalogue** item, of how exercise items for one or more rungs of the **Grammar Ladder** are made (pick a form, fill a gap, correct, transform, answer freely), with a sample; generated items are checked against it.

## Range

**Range Catalogue**:
An ordered list of B2/C1 phrases and structures worth using, prioritised by usefulness × how likely a Polish speaker is to avoid them.
_Avoid_: confusing it with the **Grammar Catalogue**, which lists errors, or the **Vocabulary List**, which the **Learner** fills with single words

**Range Profile**:
How often the **Learner** had a chance to use each **Range Catalogue** item in conversations, and how often they did. Not using an item is not an error.

**Focus Item**:
A phrase or structure from the **Range Catalogue** that the **Learner** tries to use in current conversations; how many at once is the **Range Pace**.
_Avoid_: target (a **Target** is an error being removed)

**Acquired Item**:
A **Focus Item** the **Learner** has used correctly in conversations on two different days. It returns to the queue when it goes unused for 8 weeks despite chances.

**Range Suggestion**:
A richer version of one of the **Learner**'s own sentences, using a **Focus Item**, shown after a conversation.

**Range Pace**:
How many **Focus Items** the **Learner** works on at once. It follows how quickly items become **Acquired Items**, and the **Learner** can set it.

**Phrase Set**:
Five phrasal verbs or collocations around one topic, recalled aloud in sentences and reviewed at growing intervals.
_Avoid_: confusing its items with **Focus Items**, which are practised in conversations

**Three Ways**:
An exercise in register: one message said to a friend, a colleague and a client, with a comment on tone.

**Retelling**:
An exercise in fluency: the same story told again in less time, and once more about a week later.

**Without the Word**:
An exercise in rephrasing: explaining a word without saying it or a few related words, while Claude guesses.

**Scenario**:
The situation of a conversation: what the **Learner** does and who the partner is. Built in, written from the **Learner**'s own topic, or suggested by Claude from the **Targets** and earlier conversations.

**Conversation Opening**:
Something practised lately (a **Focus Item**, a **Phrase Set** item or a Grammar **Target**) that the partner makes room for in a conversation.

**Challenging Dialogue**:
A conversation in which the partner cuts in, disagrees, asks for detail or misunderstands.

**Second Take**:
The same conversation again after feedback, compared with the first.

## Practice

**Daily Plan**:
The session that 'Start' builds for the time the **Learner** has: a warm-up of cards, the active **Targets** on their rungs, a little grammar (from 15 minutes up), a conversation and, when it fits, one of **Phrase Sets**, **Three Ways**, **Retelling**, **Without the Word** and a paragraph from the book being read. Its steps are the ordinary exercises, so each one can be skipped or done on its own instead.
_Avoid_: learning plan (that comes from a **Skills Audit**)

**Day Streak**:
Days in a row on which the **Learner** finished a round of cards or exercised for 5 minutes. One day off a week, Monday to Sunday, does not break it and does not add to it.

**Targeted Practice**:
Exercises on the active **Targets**.

**Free Practice**:
Conversations, reading aloud and shadowing not tied to a specific **Target**; errors caught there feed the **Error Profile**.

**Word List**:
Words Polish speakers often mispronounce, tagged (IT, everyday) and extended by the **Learner**.
_Avoid_: confusing it with the **Vocabulary List**

**Vocabulary List**:
Words and whole sentences whose meaning the **Learner** wants to retain, added by hand (e.g. from the **Reading Room**) and reviewed.
_Avoid_: confusing it with the **Word List**, which is about pronunciation, not meaning

**Test List**:
Things for Łukasz to try out in the app after a change, ticked off by hand. It is about the app, not about the **Learner**'s English.
_Avoid_: confusing it with the **Skills Audit** or the scoring test

## Reading

**Reading Room**:
The part of the tool for reading and listening to English books, with word translation on tap. Not assessed in the **Skills Audit**.

**Comprehension Check**:
A few short questions about the content after a chapter in the **Reading Room**; answered in writing, by choice or aloud.
