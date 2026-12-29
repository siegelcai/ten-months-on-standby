/** ISO countries this app treats as part of another one. */
const PART_OF: Record<string, string> = { PS: 'IL' };

/** The country code the app uses for an ISO alpha-2 code. */
export const appCountry = (a2: string) => PART_OF[a2] ?? a2;
