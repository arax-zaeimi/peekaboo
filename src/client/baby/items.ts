// Picture collections for the naming scenes. Pictures are the device's own emoji, so
// there is nothing to download or license, and the set can be large. Only long-supported
// emoji are used (Unicode 12 and earlier), so older tablets show them too.

export interface Item {
  /** What the voice says and the screen shows. */
  name: string;
  emoji: string;
  /** A sound or a short phrase, said after the name. */
  says?: string;
  /** A soft background colour that suits the picture. */
  bg: string;
  /** The colour word for the colour game, if it is clearly one colour. */
  color?: ColorName;
}

export type ColorName = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'brown' | 'white' | 'black';

export const ANIMALS: Item[] = [
  { name: 'Dog', emoji: '🐶', says: 'Woof woof!', bg: '#ffe9c7' },
  { name: 'Cat', emoji: '🐱', says: 'Meow!', bg: '#ffd6e0' },
  { name: 'Cow', emoji: '🐮', says: 'Moo!', bg: '#d8f5c8' },
  { name: 'Pig', emoji: '🐷', says: 'Oink oink!', bg: '#d7f3ff', color: 'pink' },
  { name: 'Sheep', emoji: '🐑', says: 'Baa baa!', bg: '#cfe8ff' },
  { name: 'Horse', emoji: '🐴', says: 'Neigh!', bg: '#fff1c1' },
  { name: 'Duck', emoji: '🦆', says: 'Quack quack!', bg: '#c7ecff' },
  { name: 'Chicken', emoji: '🐔', says: 'Cluck cluck!', bg: '#fff4cc' },
  { name: 'Chick', emoji: '🐤', says: 'Cheep cheep!', bg: '#d9f2ff', color: 'yellow' },
  { name: 'Frog', emoji: '🐸', says: 'Ribbit!', bg: '#e4f8d4', color: 'green' },
  { name: 'Lion', emoji: '🦁', says: 'Roar!', bg: '#fff0cf' },
  { name: 'Tiger', emoji: '🐯', says: 'Grrr!', bg: '#e3f6d3' },
  { name: 'Bear', emoji: '🐻', says: 'Grrr!', bg: '#ffe7a8', color: 'brown' },
  { name: 'Panda', emoji: '🐼', says: 'Munch munch!', bg: '#dff3d0' },
  { name: 'Koala', emoji: '🐨', says: 'Sleepy koala!', bg: '#e6f4e0' },
  { name: 'Monkey', emoji: '🐵', says: 'Ooh ooh ah ah!', bg: '#fff2d6' },
  { name: 'Rabbit', emoji: '🐰', says: 'Hop hop!', bg: '#e8f8e0' },
  { name: 'Mouse', emoji: '🐭', says: 'Squeak!', bg: '#ffeef2' },
  { name: 'Fox', emoji: '🦊', says: 'Yip yip!', bg: '#e5f6ff', color: 'orange' },
  { name: 'Wolf', emoji: '🐺', says: 'Awoo!', bg: '#e7ecff' },
  { name: 'Elephant', emoji: '🐘', says: 'Toot!', bg: '#fff3dc' },
  { name: 'Giraffe', emoji: '🦒', says: 'So tall!', bg: '#dff4ff' },
  { name: 'Zebra', emoji: '🦓', says: 'Stripes!', bg: '#e6f7d9' },
  { name: 'Hippo', emoji: '🦛', says: 'Splash!', bg: '#d6f0ff' },
  { name: 'Camel', emoji: '🐫', says: 'Hump hump!', bg: '#fff0d4' },
  { name: 'Owl', emoji: '🦉', says: 'Hoo hoo!', bg: '#e4e0ff' },
  { name: 'Penguin', emoji: '🐧', says: 'Waddle waddle!', bg: '#d8f1ff' },
  { name: 'Bird', emoji: '🐦', says: 'Tweet tweet!', bg: '#fff5cc', color: 'blue' },
  { name: 'Parrot', emoji: '🦜', says: 'Hello hello!', bg: '#fff3d6' },
  { name: 'Turkey', emoji: '🦃', says: 'Gobble gobble!', bg: '#e9f7dc' },
  { name: 'Peacock', emoji: '🦚', says: 'So pretty!', bg: '#fff1dc' },
  { name: 'Swan', emoji: '🦢', says: 'Honk!', bg: '#d6efff', color: 'white' },
  { name: 'Fish', emoji: '🐠', says: 'Blub blub!', bg: '#c4ebff' },
  { name: 'Whale', emoji: '🐳', says: 'Splash!', bg: '#d4f1ff' },
  { name: 'Dolphin', emoji: '🐬', says: 'Click click!', bg: '#d7f4ff' },
  { name: 'Octopus', emoji: '🐙', says: 'Wiggle wiggle!', bg: '#d8f1ff' },
  { name: 'Crab', emoji: '🦀', says: 'Snip snip!', bg: '#d9f3ff', color: 'red' },
  { name: 'Turtle', emoji: '🐢', says: 'Slow and steady!', bg: '#e3f6ff' },
  { name: 'Snail', emoji: '🐌', says: 'Slowly slowly!', bg: '#ecf8e0' },
  { name: 'Bee', emoji: '🐝', says: 'Buzz buzz!', bg: '#e9f8ff' },
  { name: 'Butterfly', emoji: '🦋', says: 'Flutter flutter!', bg: '#fff3e0', color: 'blue' },
  { name: 'Ladybug', emoji: '🐞', says: 'Spots!', bg: '#e6f7dc' },
  { name: 'Caterpillar', emoji: '🐛', says: 'Munch munch!', bg: '#fff6d6', color: 'green' },
  { name: 'Snake', emoji: '🐍', says: 'Hiss!', bg: '#fff2dc', color: 'green' },
  { name: 'Crocodile', emoji: '🐊', says: 'Snap snap!', bg: '#e3f4ff', color: 'green' },
  { name: 'Dinosaur', emoji: '🦕', says: 'Stomp stomp!', bg: '#fff1dc' },
  { name: 'Unicorn', emoji: '🦄', says: 'Magic!', bg: '#ffe9f6' },
  { name: 'Hedgehog', emoji: '🦔', says: 'Sniff sniff!', bg: '#eef8e2' },
  { name: 'Kangaroo', emoji: '🦘', says: 'Boing boing!', bg: '#fff1d8' },
  { name: 'Goat', emoji: '🐐', says: 'Maa!', bg: '#e6f6da' },
];

export const VEHICLES: Item[] = [
  { name: 'Car', emoji: '🚗', says: 'Beep beep!', bg: '#e0f2ff', color: 'red' },
  { name: 'Bus', emoji: '🚌', says: 'The wheels go round!', bg: '#e8f5ff', color: 'yellow' },
  { name: 'Taxi', emoji: '🚕', says: 'Beep!', bg: '#e6f0ff', color: 'yellow' },
  { name: 'Fire truck', emoji: '🚒', says: 'Nee naw nee naw!', bg: '#fff2e0', color: 'red' },
  { name: 'Police car', emoji: '🚓', says: 'Wee woo!', bg: '#fff5e6' },
  { name: 'Ambulance', emoji: '🚑', says: 'Nee naw!', bg: '#ffeef0', color: 'white' },
  { name: 'Tractor', emoji: '🚜', says: 'Chug chug!', bg: '#eaf8de', color: 'green' },
  { name: 'Truck', emoji: '🚚', says: 'Vroom!', bg: '#fff4dc' },
  { name: 'Train', emoji: '🚂', says: 'Choo choo!', bg: '#e9f2ff' },
  { name: 'Bicycle', emoji: '🚲', says: 'Ring ring!', bg: '#fff3e0' },
  { name: 'Motorbike', emoji: '🏍️', says: 'Vroom vroom!', bg: '#e6f6ff' },
  { name: 'Scooter', emoji: '🛴', says: 'Whee!', bg: '#ffeef8' },
  { name: 'Aeroplane', emoji: '✈️', says: 'Zoom!', bg: '#d8efff' },
  { name: 'Helicopter', emoji: '🚁', says: 'Whirr whirr!', bg: '#dcf1ff' },
  { name: 'Rocket', emoji: '🚀', says: 'Three, two, one, blast off!', bg: '#1d2a5a' },
  { name: 'Boat', emoji: '⛵', says: 'Splish splash!', bg: '#d4efff' },
  { name: 'Ship', emoji: '🚢', says: 'Toot toot!', bg: '#d6f0ff' },
  { name: 'Hot air balloon', emoji: '🎈', says: 'Up, up, up!', bg: '#dff4ff', color: 'red' },
  { name: 'Racing car', emoji: '🏎️', says: 'Zoom zoom!', bg: '#eef6ff' },
  { name: 'Digger', emoji: '🏗️', says: 'Dig dig!', bg: '#fff5d6' },
];

export const FOOD: Item[] = [
  { name: 'Apple', emoji: '🍎', says: 'Crunch!', bg: '#eaf8de', color: 'red' },
  { name: 'Banana', emoji: '🍌', says: 'Yummy!', bg: '#e2f1ff', color: 'yellow' },
  { name: 'Strawberry', emoji: '🍓', says: 'Sweet!', bg: '#e6f8dc', color: 'red' },
  { name: 'Grapes', emoji: '🍇', says: 'Yum yum!', bg: '#eef9e2', color: 'purple' },
  { name: 'Orange', emoji: '🍊', says: 'Juicy!', bg: '#e4f3ff', color: 'orange' },
  { name: 'Lemon', emoji: '🍋', says: 'Sour!', bg: '#e6f0ff', color: 'yellow' },
  { name: 'Watermelon', emoji: '🍉', says: 'Juicy!', bg: '#fff3dc' },
  { name: 'Pear', emoji: '🍐', says: 'Yummy!', bg: '#fff0e6', color: 'green' },
  { name: 'Cherries', emoji: '🍒', says: 'Two cherries!', bg: '#eaf8e2', color: 'red' },
  { name: 'Peach', emoji: '🍑', says: 'Soft and sweet!', bg: '#e8f6ff', color: 'orange' },
  { name: 'Pineapple', emoji: '🍍', says: 'Spiky!', bg: '#e3f2ff' },
  { name: 'Carrot', emoji: '🥕', says: 'Crunch crunch!', bg: '#eaf7e1', color: 'orange' },
  { name: 'Corn', emoji: '🌽', says: 'Yummy!', bg: '#e8f4ff', color: 'yellow' },
  { name: 'Broccoli', emoji: '🥦', says: 'Little trees!', bg: '#fff2e0', color: 'green' },
  { name: 'Tomato', emoji: '🍅', says: 'Squish!', bg: '#eaf8e0', color: 'red' },
  { name: 'Avocado', emoji: '🥑', says: 'Smooth!', bg: '#fff3e6', color: 'green' },
  { name: 'Bread', emoji: '🍞', says: 'Toast!', bg: '#e8f2ff', color: 'brown' },
  { name: 'Cheese', emoji: '🧀', says: 'Cheese!', bg: '#e3f0ff', color: 'yellow' },
  { name: 'Egg', emoji: '🥚', says: 'Crack!', bg: '#ffe9d6', color: 'white' },
  { name: 'Pancakes', emoji: '🥞', says: 'Flip!', bg: '#e6f3ff' },
  { name: 'Cookie', emoji: '🍪', says: 'Crunchy!', bg: '#e8f6ff', color: 'brown' },
  { name: 'Cupcake', emoji: '🧁', says: 'Sweet!', bg: '#e7f9ec' },
  { name: 'Ice cream', emoji: '🍦', says: 'Cold!', bg: '#ffe6ef' },
  { name: 'Milk', emoji: '🥛', says: 'Glug glug!', bg: '#e0f1ff', color: 'white' },
  { name: 'Pizza', emoji: '🍕', says: 'Yum!', bg: '#e9f7e0' },
  { name: 'Spaghetti', emoji: '🍝', says: 'Slurp!', bg: '#e7f3ff' },
  { name: 'Coconut', emoji: '🥥', says: 'Knock knock!', bg: '#e9f7e2', color: 'brown' },
  { name: 'Mango', emoji: '🥭', says: 'Yummy!', bg: '#e7f4ff', color: 'orange' },
  { name: 'Peanut', emoji: '🥜', says: 'Crunch!', bg: '#e8f4ff', color: 'brown' },
  { name: 'Potato', emoji: '🥔', says: 'Mash!', bg: '#e6f6dd', color: 'brown' },
];

export const HOME: Item[] = [
  { name: 'Ball', emoji: '⚽', says: 'Kick!', bg: '#e6f7d8' },
  { name: 'Teddy', emoji: '🧸', says: 'Cuddle!', bg: '#e3f1ff', color: 'brown' },
  { name: 'Book', emoji: '📖', says: 'Story time!', bg: '#fff4dc' },
  { name: 'Shoe', emoji: '👟', says: 'On your feet!', bg: '#e9f6ff' },
  { name: 'Sock', emoji: '🧦', says: 'Warm toes!', bg: '#fff1e2', color: 'red' },
  { name: 'Hat', emoji: '👒', says: 'On your head!', bg: '#e3f4ff', color: 'yellow' },
  { name: 'Spoon', emoji: '🥄', says: 'Eat up!', bg: '#ffeedd' },
  { name: 'Cup', emoji: '☕', says: 'Sip!', bg: '#e6f4ff' },
  { name: 'Bed', emoji: '🛏️', says: 'Night night!', bg: '#e8e6ff' },
  { name: 'Bath', emoji: '🛁', says: 'Splash splash!', bg: '#dff3ff' },
  { name: 'Soap', emoji: '🧼', says: 'Bubbles!', bg: '#eaf8e4' },
  { name: 'Key', emoji: '🔑', says: 'Click!', bg: '#e9f1ff', color: 'yellow' },
  { name: 'Clock', emoji: '⏰', says: 'Tick tock!', bg: '#fff3dc', color: 'red' },
  { name: 'Phone', emoji: '📞', says: 'Hello?', bg: '#e7f6ff', color: 'red' },
  { name: 'Umbrella', emoji: '☂️', says: 'Pitter patter!', bg: '#e6f3ff', color: 'purple' },
  { name: 'Present', emoji: '🎁', says: 'Surprise!', bg: '#fff1e0' },
  { name: 'Balloon', emoji: '🎈', says: 'Pop!', bg: '#e1f3ff', color: 'red' },
  { name: 'Drum', emoji: '🥁', says: 'Boom boom!', bg: '#fff4de' },
  { name: 'Guitar', emoji: '🎸', says: 'Strum strum!', bg: '#e7f5ff' },
  { name: 'Kite', emoji: '🪁', says: 'Up in the sky!', bg: '#ddf2ff' },
  { name: 'Blocks', emoji: '🧱', says: 'Build it up!', bg: '#e8f6ff', color: 'red' },
  { name: 'House', emoji: '🏠', says: 'Home sweet home!', bg: '#dff4ff' },
  { name: 'Flower', emoji: '🌼', says: 'Smell the flower!', bg: '#e6f7ff', color: 'yellow' },
  { name: 'Tree', emoji: '🌳', says: 'So tall!', bg: '#e1f3ff', color: 'green' },
  { name: 'Baby', emoji: '👶', says: 'Hello baby!', bg: '#fff0e6' },
  { name: 'Glasses', emoji: '👓', says: 'I can see!', bg: '#fff3e6' },
];

export const SKY: Item[] = [
  { name: 'Sun', emoji: '☀️', says: 'Good morning!', bg: '#bfe6ff', color: 'yellow' },
  { name: 'Moon', emoji: '🌙', says: 'Good night!', bg: '#1c2650', color: 'yellow' },
  { name: 'Star', emoji: '⭐', says: 'Twinkle twinkle!', bg: '#202b5c', color: 'yellow' },
  { name: 'Cloud', emoji: '☁️', says: 'Fluffy!', bg: '#9fd3ff', color: 'white' },
  { name: 'Rain', emoji: '🌧️', says: 'Pitter patter!', bg: '#b9c9da' },
  { name: 'Rainbow', emoji: '🌈', says: 'So many colours!', bg: '#d8f0ff' },
  { name: 'Snow', emoji: '❄️', says: 'Brrr, cold!', bg: '#d7ecff', color: 'white' },
  { name: 'Thunder', emoji: '⚡', says: 'Boom!', bg: '#38406b', color: 'yellow' },
  { name: 'Wind', emoji: '🌬️', says: 'Whoosh!', bg: '#cfe9ff' },
  { name: 'Snowman', emoji: '⛄', says: 'Hello snowman!', bg: '#cfe5ff' },
  { name: 'Leaf', emoji: '🍁', says: 'Falling leaves!', bg: '#fff1dc', color: 'orange' },
  { name: 'Volcano', emoji: '🌋', says: 'Rumble!', bg: '#ffe7d6' },
];

/** Letters with a picture that starts with them. */
export const ABC: [string, Item][] = [
  ['A', { name: 'Apple', emoji: '🍎', bg: '#eaf8de' }], ['B', { name: 'Ball', emoji: '⚽', bg: '#e6f7d8' }],
  ['C', { name: 'Cat', emoji: '🐱', bg: '#ffd6e0' }], ['D', { name: 'Dog', emoji: '🐶', bg: '#ffe9c7' }],
  ['E', { name: 'Elephant', emoji: '🐘', bg: '#fff3dc' }], ['F', { name: 'Fish', emoji: '🐠', bg: '#c4ebff' }],
  ['G', { name: 'Grapes', emoji: '🍇', bg: '#eef9e2' }], ['H', { name: 'Hat', emoji: '👒', bg: '#e3f4ff' }],
  ['I', { name: 'Ice cream', emoji: '🍦', bg: '#ffe6ef' }], ['J', { name: 'Juice', emoji: '🧃', bg: '#e9f6ff' }],
  ['K', { name: 'Kite', emoji: '🪁', bg: '#ddf2ff' }], ['L', { name: 'Lion', emoji: '🦁', bg: '#fff0cf' }],
  ['M', { name: 'Moon', emoji: '🌙', bg: '#dfe4ff' }], ['N', { name: 'Nose', emoji: '👃', bg: '#fff0e6' }],
  ['O', { name: 'Octopus', emoji: '🐙', bg: '#d8f1ff' }], ['P', { name: 'Pig', emoji: '🐷', bg: '#d7f3ff' }],
  ['Q', { name: 'Queen', emoji: '👑', bg: '#f2e8ff' }], ['R', { name: 'Rabbit', emoji: '🐰', bg: '#e8f8e0' }],
  ['S', { name: 'Sun', emoji: '☀️', bg: '#d6efff' }], ['T', { name: 'Train', emoji: '🚂', bg: '#e9f2ff' }],
  ['U', { name: 'Umbrella', emoji: '☂️', bg: '#e6f3ff' }], ['V', { name: 'Violin', emoji: '🎻', bg: '#fff3e6' }],
  ['W', { name: 'Whale', emoji: '🐳', bg: '#d4f1ff' }], ['X', { name: 'Xylophone', emoji: '🎹', bg: '#fff4dc' }],
  ['Y', { name: 'Yo-yo', emoji: '🪀', bg: '#eef6ff' }], ['Z', { name: 'Zebra', emoji: '🦓', bg: '#e6f7d9' }],
];

export const COLOR_HEX: Record<ColorName, string> = {
  red: '#e63946', orange: '#fb8500', yellow: '#ffbe0b', green: '#2a9d4f', blue: '#3a86ff',
  purple: '#8338ec', pink: '#ff66c4', brown: '#8a5a2b', white: '#ffffff', black: '#111111',
};

/** Everything that has a clear colour, for the colours game. */
export const COLORED: Item[] = [...ANIMALS, ...VEHICLES, ...FOOD, ...HOME, ...SKY].filter((i) => i.color);
