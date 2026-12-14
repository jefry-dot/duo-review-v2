export interface CuratedPassage {
  id: string;
  level: 'A2' | 'B1' | 'B2' | 'C1';
  category: string;
  title: string;
  sourceNote: string;
  body: string;
}

export const CURATED_PASSAGES: CuratedPassage[] = [
  {
    id: 'cur_async_updates',
    level: 'A2',
    category: 'Workplace',
    title: 'Writing Clear Asynchronous Updates',
    sourceNote: 'Track A · Remote Team Communication',
    body: `Remote engineering teams rely heavily on concise written updates to stay aligned across different schedules. Instead of sending a vague message like "still working on it," an effective update states what was completed, what comes next, and whether anything is blocked.

For example, a developer might write: "I finished testing the login endpoint this morning. Next, I will optimize the database query before Friday's deadline. No blockers at the moment." This brief structure saves everyone time and prevents unnecessary meetings.

Over time, clear asynchronous habits build trust among teammates. When people can confirm project status in thirty seconds, they spend more energy solving meaningful technical problems.`,
  },
  {
    id: 'cur_star_interview',
    level: 'B1',
    category: 'Career & LPDP',
    title: 'How to Structure a Compelling Interview Story',
    sourceNote: 'Track A · Job & Scholarship Interview',
    body: `Many strong candidates struggle during interviews not because they lack experience, but because their answers wander without a clear structure. A reliable approach is the STAR framework: Situation, Task, Action, and Result.

Begin by describing the context briefly in two sentences so the interviewer understands the challenge. Next, clarify your exact responsibility rather than speaking only about what the entire team did. Then explain the concrete steps you took to figure out the root cause and implement a viable solution.

Finally, always end with measurable outcomes. Mentioning that your automation cut weekly reporting time in half or helped the team meet a tight deadline leaves a far stronger impression than general claims about working hard.`,
  },
  {
    id: 'cur_web_caching',
    level: 'B1',
    category: 'Tech & Product',
    title: 'Why Caching Makes Modern Apps Feel Instant',
    sourceNote: 'Track A · Practical Tech Reading',
    body: `Whenever an application asks a remote server or artificial intelligence model to compute the same answer repeatedly, users experience noticeable delays and teams pay unnecessary costs. Caching solves this bottleneck by storing frequent results closer to the user.

Consider a language learning app that looks up word definitions or synthesizes audio clips. The first time someone checks an unfamiliar academic word, the server fetches the explanation and saves it in a lightweight cache. On every subsequent request, the app retrieves the stored entry in milliseconds without calling the external model again.

That being said, engineers must still design sensible invalidation rules. If a user edits a flashcard's meaning or example sentence, stale cached questions should be cleared promptly so the study session remains accurate.`,
  },
  {
    id: 'cur_mangroves',
    level: 'B2',
    category: 'TOEFL Science',
    title: 'How Mangrove Forests Mitigate Coastal Erosion',
    sourceNote: 'Track B · TOEFL Environmental Biology',
    body: `Along tropical coastlines across Southeast Asia, mangrove forests serve as natural barriers against storm surges and gradual shoreline retreat. Their dense, tangled root systems absorb wave energy long before water reaches inland settlements, substantially reducing flood damage during seasonal cyclones.

In addition to physical protection, mangroves play a crucial role in trapping fine sediment carried by rivers and tides. Over decades, this accumulated silt stabilizes the seabed and creates sheltered nurseries where juvenile fish, crabs, and shrimp thrive in abundant nutrients.

Despite these ecological benefits, rapid coastal development and aquaculture expansion have diminished mangrove coverage worldwide. Recent empirical studies advocate restoring native coastal belts as a more cost-effective and sustainable alternative to constructing concrete seawalls.`,
  },
  {
    id: 'cur_spacing_effect',
    level: 'B2',
    category: 'TOEFL Psychology',
    title: 'The Spacing Effect and Active Recall in Human Memory',
    sourceNote: 'Track B · TOEFL Cognitive Science',
    body: `Students frequently assume that rereading a textbook chapter several times in one evening guarantees long-term mastery. Cognitive psychologists, however, have repeatedly demonstrated that massed repetition creates an illusion of fluency rather than durable retention.

A far more plausible strategy combines spaced repetition with active recall. When learners retrieve a vocabulary word from memory just as they are about to forget it, the brain strengthens the neural pathways associated with that item. Consequently, intervals between reviews can expand progressively from one day to several weeks without sacrificing accuracy.

Although retrieving an answer feels more effortful than passively highlighting notes, researchers point out that this desirable difficulty is precisely what consolidates fragile short-term traces into stable knowledge.`,
  },
  {
    id: 'cur_venus_greenhouse',
    level: 'C1',
    category: 'TOEFL Astronomy',
    title: 'Why Venus Became a Runaway Greenhouse World',
    sourceNote: 'Track B · TOEFL Planetary Science',
    body: `Because Venus and Earth share nearly identical diameters and bulk densities, early astronomers speculated that Venus might harbor temperate oceans beneath its unbroken shroud of reflective clouds. Subsequent robotic missions in the 1960s shattered that assumption, recording surface pressures ninety times greater than Earth's and temperatures hot enough to melt lead.

Planetary scientists attribute this inhospitable environment to a runaway greenhouse feedback loop. Receiving substantially more solar radiation than Earth, young Venus likely lost any primordial surface water through evaporation. Because water vapor itself traps infrared heat, rising temperatures accelerated evaporation until ultraviolet sunlight split water molecules apart, allowing hydrogen to escape into space.

Without liquid oceans to dissolve atmospheric carbon dioxide into carbonate rocks, volcanic gases accumulated unchecked. Today, Venus offers a stark empirical benchmark for understanding how subtle shifts in planetary energy balance can trigger irreversible climatic divergence.`,
  },
];
