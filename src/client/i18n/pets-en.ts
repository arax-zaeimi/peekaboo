// English text for pets: profile, records, schedules, health and the sitter card.
// pets-fa.ts must provide the same keys (checked by the type system).

const num = (k: number) => String(k);

export const petsEn = {
  kind: {
    title: 'Who are you adding?',
    baby: 'A baby',
    pet: 'A pet',
    babyHint: 'Feeds, sleep, growth and vaccines.',
    petHint: 'Meals, walks, health, medicine and a sitter card.',
  },
  species: { dog: 'Dog', cat: 'Cat', other: 'Other pet' } as Record<string, string>,

  form: {
    name: 'Pet name',
    species: 'What kind of pet?',
    breed: 'Breed',
    breedHelp: 'Optional.',
    birth: 'Birthday',
    approx: 'This is a best guess',
    approxHelp: 'For a rescue, a guess is fine.',
    sex: 'Sex',
    female: 'Female',
    male: 'Male',
    notSay: 'Not sure',
    fixed: 'Spayed or neutered',
    microchip: 'Microchip number',
    details: 'For sitters and emergencies',
    detailsHelp: 'Only your family sees this, unless you share the sitter card.',
    vetName: 'Regular vet or clinic',
    emergencyName: 'Emergency vet',
    phone: 'Phone',
    health: 'Allergies and health conditions',
    healthPlaceholder: 'Allergic to chicken. Takes thyroid medicine.',
    routine: 'Food and daily routine',
    routinePlaceholder: '1 cup of kibble at 7 am and 6 pm. A walk after breakfast.',
    sitter: 'What a sitter should know',
    sitterPlaceholder: 'Pulls on the leash. Afraid of thunder. Call me first if it is not urgent.',
    add: 'Add pet',
    firstTitle: 'Tell us about your pet',
    firstSub: 'You can add a baby too, any time.',
    chooseSub: 'You can add more later.',
    clear: 'Clear',
  },

  nav: { growth: 'Weight', health: 'Health', reports: 'Reports', switch: 'Switch baby or pet', add: 'Add a baby or pet' },

  /** Names used in forms and in the one-line descriptions of records. */
  signs: {
    vomiting: 'Vomiting', diarrhea: 'Diarrhea', 'not-eating': 'Not eating', 'low-energy': 'Low energy', hiding: 'Hiding',
    limping: 'Limping', scratching: 'Scratching or itching', coughing: 'Coughing', sneezing: 'Sneezing', 'drinking-more': 'Drinking more',
    straining: 'Straining to pee', breathing: 'Trouble breathing', 'swollen-belly': 'Swollen belly', 'ate-toxin': 'Ate something harmful',
    seizure: 'Seizure', other: 'Something else',
  } as Record<string, string>,
  severity: { mild: 'Mild', moderate: 'Moderate', severe: 'Severe' } as Record<string, string>,
  stools: { normal: 'Normal', soft: 'Soft', watery: 'Watery', hard: 'Hard', bloody: 'Bloody' } as Record<string, string>,
  shots: {
    rabies: 'Rabies', dhpp: 'Distemper and parvo (DHPP)', bordetella: 'Kennel cough (Bordetella)', lepto: 'Leptospirosis', lyme: 'Lyme disease',
    flu: 'Dog flu', fvrcp: 'Cat core vaccine (FVRCP)', felv: 'Feline leukemia (FeLV)', other: 'Another shot',
  } as Record<string, string>,
  tasks: { bath: 'Bath', brush: 'Brushing', nails: 'Nail trim', teeth: 'Teeth brushing', ears: 'Ear cleaning', other: 'Grooming' } as Record<string, string>,
  ate: { all: 'Ate it all', some: 'Ate some', none: 'Did not eat' } as Record<string, string>,
  water: { less: 'Less than usual', normal: 'Normal', more: 'More than usual' } as Record<string, string>,

  describe: {
    meal: (ate: string, food?: string, grams?: number) => `Meal${food ? ` · ${food}` : ''}${grams ? ` · ${num(grams)} g` : ''} · ${ate.toLowerCase()}`,
    treat: (food?: string) => `Treat${food ? ` · ${food}` : ''}`,
    water: (amount: string) => `Water · ${amount.toLowerCase()}`,
    potty: (pee: boolean, poop: boolean, stool?: string) => `${[pee && 'Pee', poop && 'Poop'].filter(Boolean).join(' and ')}${stool && poop ? ` · ${stool.toLowerCase()}` : ''}`,
    walk: 'Walk',
    symptom: (signs: string[], severity: string) => `${signs.join(', ')} · ${severity.toLowerCase()}`,
    weight: (kg: number, bcs?: number) => `${num(kg)} kg${bcs ? ` · body score ${num(bcs)}/9` : ''}`,
    shot: (name: string) => `${name} shot`,
    vet: (reason: string) => `Vet · ${reason}`,
    groom: (task: string) => task,
  },

  age: {
    days: (k: number) => `${k} ${k === 1 ? 'day' : 'days'}`,
    weeks: (k: number) => `${k} ${k === 1 ? 'week' : 'weeks'}`,
  },

  tiles: {
    meals: 'Meals', walks: 'Walks', bathroom: 'Bathroom', water: 'Water', medicine: 'Medicine', symptoms: 'Symptoms', grooming: 'Grooming', vet: 'Vet visits',
    notEaten: (k: number) => `${k} not eaten`,
    treats: (k: number) => `${k} ${k === 1 ? 'treat' : 'treats'}`,
    walkCount: (k: number) => `${k} ${k === 1 ? 'walk' : 'walks'}`,
    peePoop: (pee: number, poop: number) => `${pee} pee · ${poop} poop`,
  },

  chart: {
    titles: { meals: 'Meals per day', walks: 'Walking time per day', bathroom: 'Bathroom visits per day', water: 'Water checks per day' } as Record<string, string>,
    labels: { meals: 'Meals', walks: 'Walks', bathroom: 'Bathroom', water: 'Water' } as Record<string, string>,
  },

  log: {
    mealKind: 'What was it?', meal: 'Meal', treat: 'Treat', ate: 'How much was eaten?', food: 'Food (optional)', foodPlaceholder: 'Kibble, chicken, wet food',
    grams: 'Amount (optional)', waterAmount: 'How much water?', pee: 'Pee', poop: 'Poop', stool: 'What was the stool like?',
    signs: 'What did you notice?', severity: 'How bad is it?', kg: 'Weight', bcs: 'Body condition score, 1 to 9 (optional)',
    bcsHelp: 'About 4 or 5 is ideal. Your vet can show you how to score.', shotWhich: 'Which shot?', dueAgain: 'Next one due (optional)',
    dueAgainHelp: 'Your vet tells you when.', reason: 'Reason for the visit', reasonPlaceholder: 'Yearly check, limping, shots', vetName: 'Vet or clinic (optional)',
    cost: 'Cost (optional)', followUp: 'Follow-up on (optional)', task: 'What was done?', tempHelp: 'Normal for dogs and cats is about 38.3 to 39.2 °C.',
    startWalk: 'Start walk', endWalk: 'End walk',
    emptyToday: 'Nothing logged yet today. Tap a button above to log a meal, a walk or a bathroom visit.',
  },

  today: {
    old: (age: string) => `${age} old`,
    lastMeal: 'Last meal', lastBathroom: 'Last bathroom', lastWalk: 'Last walk', walkingNow: 'Out on a walk',
    quick: { meal: 'Meal', walk: 'Walk', potty: 'Bathroom', water: 'Water' },
    stopWalk: 'End walk',
    careTitle: 'Medicine and care', manage: 'Manage', nothingDue: 'Nothing due today.', done: 'Done', undo: 'Undo',
    watchTitle: 'Worth a call to the vet',
    watchSub: 'These are patterns in what you logged, not a diagnosis. If you are worried, call your vet.',
    callVet: (name: string) => `Call ${name}`, callEmergency: 'Call the emergency vet', noVetPhone: 'Add your vet’s phone in the profile to call from here.',
    shotsOverdue: (k: number) => `${k} ${k === 1 ? 'shot is' : 'shots are'} overdue`, shotsSoon: (k: number) => `${k} ${k === 1 ? 'shot is' : 'shots are'} due soon`,
    seeHealth: 'See health',
    week: 'Last 7 days', month: 'Last 30 days',
  },

  flags: {
    urgent: {
      straining: 'Straining to pee, or passing little or no urine, can be an emergency. Call a vet now.',
      breathing: 'Trouble breathing is an emergency. Go to a vet now.',
      'swollen-belly': 'A swollen or hard belly can be an emergency, especially in a large dog. Go to a vet now.',
      'ate-toxin': 'Ate something harmful? Call a vet or a pet poison line now, before any signs show.',
      seizure: 'A seizure needs a vet now.',
    } as Record<string, string>,
    strainingCat: 'A cat straining to pee, or passing little or no urine, can have a blockage. This can be life-threatening within a day. Go to a vet now.',
    severe: 'You marked something as severe. Call your vet now.',
    tempExtreme: 'That temperature is far from normal (usually 38.3 to 39.2 °C). Call a vet now.',
    fever: 'A temperature of 39.5 °C or more is a fever. Tell your vet today.',
    vomitingMany: (k: number) => `Vomited ${k} times in a day. Call your vet today.`,
    vomitingDays: (k: number) => `Vomiting on ${k} of the last 4 days. Tell your vet.`,
    diarrhea: (k: number) => `Loose stools on ${k} of the last 3 days. Tell your vet if it continues.`,
    bloodStool: 'Blood in the stool. Tell your vet today.',
    notEating: 'Skipped the last meals. If it goes on for a day or two, call your vet.',
    notEatingCat: 'Skipped the last meals. Cats should not go a full day without eating. Call your vet.',
    drinkingMore: (k: number) => `Drinking more than usual on ${k} of the last 5 days. This can be an early sign of illness. Tell your vet.`,
    lowEnergy: (k: number) => `Low energy or hiding on ${k} of the last 3 days. Pets often hide pain. Tell your vet.`,
    weightLoss: (pct: number) => `Weight is down ${pct}% lately. Tell your vet.`,
    weightGain: (pct: number) => `Weight is up ${pct}% over about 3 months. Ask your vet about food and exercise.`,
  },

  plans: {
    title: 'Medicine and care', intro: 'Medicine, flea and tick, worming and grooming that repeat. Mark each one done and the next is worked out for you.',
    kinds: { med: 'Medicine', prevent: 'Flea, tick or worming', task: 'Grooming or other care' } as Record<string, string>,
    namePlaceholders: { med: 'Apoquel', prevent: 'Flea and tick', task: 'Nail trim' } as Record<string, string>,
    kind: 'What kind of care?', task: 'Which task?', taskName: 'Name (optional)', name: 'Name',
    freq: 'How often?', daily: 'Every day, at set times', every: 'Every few days, weeks or months',
    times: 'Times of day', everyN: 'Every how many?', unit: 'Days, weeks, months or years',
    units: { day: 'Days', week: 'Weeks', month: 'Months', year: 'Years' } as Record<string, string>,
    start: 'First due on', startHelp: 'The first day it is due.', end: 'Last day (optional)', endHelp: 'For a course of medicine.',
    dailyAt: (times: string) => `Every day at ${times}`,
    everyUnit: (k: number, unit: string) => {
      const one = { day: 'day', week: 'week', month: 'month', year: 'year' }[unit] ?? unit;
      return k === 1 ? `Every ${one}` : `Every ${k} ${one}s`;
    },
    until: (d: string) => `until ${d}`,
    doneAt: (time: string) => `Done at ${time}`,
    today: 'Today', tomorrow: 'Tomorrow', daysLate: (k: number) => `${k} ${k === 1 ? 'day' : 'days'} late`,
    last: (d: string) => `Last: ${d}`, next: (d: string) => `Next: ${d}`, never: 'Not done yet', finished: 'Finished',
    add: 'Add care', edit: 'Change', empty: 'Nothing set up yet. Add the medicine or flea and tick treatment and Peekaboo keeps track.',
    save: 'Save', saved: 'Saved', deleteTitle: 'Delete this care?', deleteBody: 'The records of doses already given stay.', delete: 'Delete',
    markDone: 'Done', status: { overdue: 'Overdue', due: 'Due', upcoming: 'Coming up', done: 'Done' } as Record<string, string>,
  },

  health: {
    title: 'Health',
    shots: 'Shots', shotsHelp: 'Record each shot and when the next is due. Peekaboo reminds you here and on Today.',
    state: { overdue: 'Overdue', soon: 'Due soon', none: 'Not recorded', ok: 'Up to date' } as Record<string, string>,
    given: (d: string) => `Given ${d}`, dueOn: (d: string) => `Next due ${d}`,
    addShot: 'Record a shot',
    guideTitle: 'A general timeline', guideNote: 'Your vet knows the schedule where you live. This is only a guide.',
    guide: {
      dog: [
        '6 to 8 weeks: first distemper and parvo (DHPP) shot, then boosters every 2 to 4 weeks until about 16 weeks.',
        '12 to 16 weeks: first rabies shot (the rules differ by place).',
        'About 1 year: boosters for DHPP and rabies.',
        'Then every 1 to 3 years, as your vet and local rules say.',
        'Bordetella, Lyme, leptospirosis and dog flu depend on where you live and what your dog does.',
      ],
      cat: [
        '6 to 8 weeks: first FVRCP shot, then boosters every 2 to 4 weeks until about 16 weeks.',
        '12 to 16 weeks: first rabies shot (the rules differ by place).',
        'Kittens: FeLV is usually 2 shots a few weeks apart and a booster at 1 year. Adult cats go by risk, such as going outside.',
        'About 1 year: boosters.',
        'Then every 1 to 3 years, as your vet says.',
      ],
      other: ['Ask your vet which shots your pet needs, and when.'],
    } as Record<string, string[]>,
    visits: 'Vet visits', noVisits: 'No visits yet.', logVisit: 'Log a visit', followUp: (d: string) => `Follow-up ${d}`, cost: (c: string) => `Cost ${c}`,
    cardTitle: 'Sitter and emergency card', cardHint: 'One page to share with a sitter, a kennel or an emergency vet.', openCard: 'Open the card',
    conditions: 'Allergies and conditions', editProfile: 'Edit profile',
  },

  weight: {
    title: 'Weight', add: 'Add a weigh-in', empty: 'No weigh-ins yet. Weigh at home: step on a scale with your pet, then without, and subtract.',
    latest: 'Latest', change: (pct: number, days: number) => `${pct > 0 ? '+' : ''}${pct}% over about ${days} days`,
    scoreLabel: 'Body condition', scoreNote: 'About 4 or 5 is ideal for most pets.',
    chart: 'Weight over time', history: 'History', young: 'A growing pet gains weight. Changes matter most for an adult.',
  },

  reports: { title: 'Reports', days7: '7 days', days30: '30 days', empty: 'Nothing logged in this time yet.' },

  /** Shown on Monitor when the family has a pet: the baby screen works as a pet cam. */
  cam: {
    title: 'A spare phone makes a pet cam',
    body: 'Set up an old phone or tablet as a baby screen and put it where your pet is. You watch and hear them live, and can talk to them. Sound alerts work while this app is open.',
  },

  /** Smart insights for a pet: replaces the baby wording where it differs. */
  insights: {
    sub: (age: string) => `What suits a pet of ${age}, and what comes next`,
    offBody: 'Peekaboo can use an AI model to explain what is typical for your pet right now, what comes next, and patterns in your log.',
    consent: [
      'Only an anonymous summary is sent: species, breed, age, weight trend and counts from the last week.',
      'Never your pet’s name, your vet, your notes, exact dates or anything that identifies you.',
      'It is general information, not veterinary advice.',
    ],
    consentPets: 'For a pet, only the species, breed, age, weight trend and counts from the last week are sent. Never its name, your vet, your notes or exact dates.',
    watch: 'Call the vet if',
    disclaimer: 'General information, not veterinary advice. If you are worried, call your vet.',
    askPlaceholder: 'Is it normal that he sleeps most of the day?',
    urgent: 'This may need a vet soon. Call your vet or an emergency vet now.',
  },

  card: {
    title: (name: string) => `${name}: care card`,
    about: 'About', approx: 'age is a guess', food: 'Food and routine', care: 'Medicine and care', health: 'Health', vets: 'Vets and emergencies', sitter: 'Good to know',
    dueOn: (d: string) => `next due ${d}`, given: (d: string) => `given ${d}`,
    emergency: 'Emergency vet:',
    poison: 'Poison help (fees may apply): ASPCA 888-426-4435 · Pet Poison Helpline 855-764-7661',
    permission: (name: string) => `I give permission for ${name} to be taken to a vet in an emergency, and I will cover urgent care.`,
    permissionToggle: (name: string) => `Include permission to take ${name} to a vet`,
    share: 'Share', copy: 'Copy', print: 'Print', copied: 'Copied',
    hint: 'You choose who gets this. Nothing is sent anywhere until you share it.',
    empty: 'Add details in the profile and they appear here.',
  },
};

export type PetsMessages = typeof petsEn;
