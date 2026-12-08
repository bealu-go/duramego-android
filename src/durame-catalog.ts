export type CatalogOption = {
  name: string
  priceEtb: number
  kind?: 'choice' | 'addon'
  group?: string
}

export type CatalogItem = {
  name: string
  priceEtb: number
  options?: CatalogOption[]
}

export type CatalogMerchant = {
  name: string
  vertical: 'Food' | 'Grocery' | 'Local Retail' | 'Construction Material'
  zoneName: 'Durame Central' | 'Durame North'
  lat: number
  lon: number
  address: string
  items: CatalogItem[]
}

const SUCCESS_FISON_EXTRAS: CatalogOption[] = [
  { name: 'Ketchup', priceEtb: 0, kind: 'addon' },
  { name: 'Mayonnaise', priceEtb: 0, kind: 'addon' },
]

const WOW_EXTRAS: CatalogOption[] = [
  { name: 'Ketchup', priceEtb: 20, kind: 'addon' },
  { name: 'Mayonnaise', priceEtb: 20, kind: 'addon' },
  { name: 'Ketchup and Mayonnaise Mix', priceEtb: 35, kind: 'addon' },
]

const BEST_JUICE_EXTRAS: CatalogOption[] = [
  { name: 'Bread', priceEtb: 20, kind: 'addon' },
  { name: 'Extra Vimto', priceEtb: 20, kind: 'addon' },
]

const BEST_NORMAL_JUICE_OPTIONS: CatalogOption[] = [
  { name: 'Mango', priceEtb: 0, kind: 'choice', group: 'Flavor' },
  { name: 'Papaya', priceEtb: 0, kind: 'choice', group: 'Flavor' },
  { name: 'Avocado', priceEtb: 0, kind: 'choice', group: 'Flavor' },
  ...BEST_JUICE_EXTRAS,
]

const FRESH_JUICE_EXTRAS: CatalogOption[] = [
  { name: 'Enjera', priceEtb: 30, kind: 'addon' },
  { name: 'Bread', priceEtb: 20, kind: 'addon' },
  { name: 'Macchiato', priceEtb: 60, kind: 'addon' },
]

export const DURAME_FOOD_CATALOG: CatalogMerchant[] = [
  {
    name: 'Success Restaurant',
    vertical: 'Food',
    zoneName: 'Durame Central',
    lat: 7.2358,
    lon: 37.9018,
    address: 'Main Square, Durame',
    items: [
      { name: 'Burger', priceEtb: 500, options: SUCCESS_FISON_EXTRAS },
      { name: 'Special Burger', priceEtb: 600, options: SUCCESS_FISON_EXTRAS },
      { name: 'Pizza Special', priceEtb: 700, options: SUCCESS_FISON_EXTRAS },
      { name: 'Chips', priceEtb: 200, options: SUCCESS_FISON_EXTRAS },
      { name: 'Sandwich', priceEtb: 300, options: SUCCESS_FISON_EXTRAS },
      { name: 'Egg Sandwich', priceEtb: 350, options: SUCCESS_FISON_EXTRAS },
      { name: 'Sandwich Special', priceEtb: 500, options: SUCCESS_FISON_EXTRAS },
    ],
  },
  {
    name: 'Success Pastry and Bakery',
    vertical: 'Food',
    zoneName: 'Durame Central',
    lat: 7.2359,
    lon: 37.9019,
    address: 'Next to Success Restaurant, Durame',
    items: [
      { name: 'Bread', priceEtb: 15 },
      { name: 'Bread Big One', priceEtb: 50 },
      { name: 'Cookies (1kg)', priceEtb: 200 },
      { name: 'White/Black Forest Cake', priceEtb: 60 },
      { name: 'Soft Cake', priceEtb: 50 },
    ],
  },
  {
    name: 'Wow Restaurant',
    vertical: 'Food',
    zoneName: 'Durame Central',
    lat: 7.2368,
    lon: 37.9028,
    address: 'Stadium Road, Durame',
    items: [
      { name: 'Burger', priceEtb: 500, options: WOW_EXTRAS },
      { name: 'Special Burger', priceEtb: 600, options: WOW_EXTRAS },
      { name: 'Pizza Special', priceEtb: 700, options: WOW_EXTRAS },
      { name: 'Chips', priceEtb: 200, options: WOW_EXTRAS },
      { name: 'Sandwich', priceEtb: 250, options: WOW_EXTRAS },
      { name: 'Egg Sandwich', priceEtb: 300, options: WOW_EXTRAS },
      { name: 'Sandwich Special', priceEtb: 500, options: WOW_EXTRAS },
      { name: 'Enjera Firfir', priceEtb: 200 },
      { name: 'Wow Special Combo', priceEtb: 500, options: WOW_EXTRAS },
    ],
  },
  {
    name: 'Fison',
    vertical: 'Food',
    zoneName: 'Durame Central',
    lat: 7.2352,
    lon: 37.9022,
    address: 'Circle Area, Durame',
    items: [
      { name: 'Burger', priceEtb: 500, options: SUCCESS_FISON_EXTRAS },
      { name: 'Special Burger', priceEtb: 600, options: SUCCESS_FISON_EXTRAS },
      { name: 'Pizza Special', priceEtb: 700, options: SUCCESS_FISON_EXTRAS },
      { name: 'Chips', priceEtb: 200, options: SUCCESS_FISON_EXTRAS },
      { name: 'Sandwich', priceEtb: 250, options: SUCCESS_FISON_EXTRAS },
      { name: 'Egg Sandwich', priceEtb: 300, options: SUCCESS_FISON_EXTRAS },
      { name: 'Sandwich Special', priceEtb: 500, options: SUCCESS_FISON_EXTRAS },
      { name: 'Special Burrito', priceEtb: 350, options: SUCCESS_FISON_EXTRAS },
      { name: 'Chechebsa', priceEtb: 250 },
    ],
  },
  {
    name: 'Best Juice',
    vertical: 'Food',
    zoneName: 'Durame Central',
    lat: 7.2363,
    lon: 37.9012,
    address: 'Commercial Street, Durame',
    items: [
      { name: 'Normal Juice', priceEtb: 120, options: BEST_NORMAL_JUICE_OPTIONS },
      { name: 'Spris', priceEtb: 150, options: BEST_JUICE_EXTRAS },
      { name: 'Best Special', priceEtb: 200, options: BEST_JUICE_EXTRAS },
    ],
  },
  {
    name: 'Road House',
    vertical: 'Food',
    zoneName: 'Durame Central',
    lat: 7.2375,
    lon: 37.8998,
    address: 'Hospital Road, Durame',
    items: [
      { name: 'Egg Sandwich', priceEtb: 250 },
      { name: 'Enjera Firfir', priceEtb: 150 },
      { name: "Pasta Be'Enkulal", priceEtb: 150 },
      { name: 'Special Firfir', priceEtb: 230 },
      { name: 'Tefersho', priceEtb: 300 },
      { name: 'Tefersho Bekey', priceEtb: 300 },
    ],
  },
  {
    name: 'Alem Restaurant',
    vertical: 'Food',
    zoneName: 'Durame Central',
    lat: 7.2349,
    lon: 37.9016,
    address: 'Unity Square, Durame',
    items: [
      { name: 'Pasta Special', priceEtb: 200 },
      { name: 'Maccaroni Special', priceEtb: 200 },
      { name: 'Enjera Firfir', priceEtb: 150 },
      { name: "Pasta Be'Enkulal", priceEtb: 150 },
      { name: 'Special Firfir', priceEtb: 200 },
      { name: 'Beyaynetu', priceEtb: 120 },
    ],
  },
  {
    name: 'Fresh Juice and Food',
    vertical: 'Food',
    zoneName: 'Durame North',
    lat: 7.2382,
    lon: 37.9014,
    address: 'Bus Station Road, Durame',
    items: [
      { name: 'Special Ertb', priceEtb: 130, options: FRESH_JUICE_EXTRAS },
      { name: 'Ertb', priceEtb: 110, options: FRESH_JUICE_EXTRAS },
      { name: 'Egg Sandwich', priceEtb: 250, options: FRESH_JUICE_EXTRAS },
      { name: 'Enjera Firfir', priceEtb: 150, options: FRESH_JUICE_EXTRAS },
      { name: "Pasta Be'Enkulal", priceEtb: 150, options: FRESH_JUICE_EXTRAS },
      { name: 'Special Firfir', priceEtb: 230, options: FRESH_JUICE_EXTRAS },
      { name: 'Tefersho', priceEtb: 300, options: FRESH_JUICE_EXTRAS },
      { name: 'Tefersho Bekey', priceEtb: 300, options: FRESH_JUICE_EXTRAS },
    ],
  },
]
