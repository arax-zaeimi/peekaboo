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
};

export type PetsMessages = typeof petsEn;
