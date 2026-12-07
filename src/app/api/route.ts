import { NextResponse } from 'next/server';

export interface DailyClimateChallenge {
  id: string;
  dateKey: string;
  title: string;
  description: string;
  climateModifier: {
    id: string;
    label: string;
    summary: string;
    yieldMultiplier: number;
    waterDrainMultiplier: number;
  };
  targetGoal: {
    metric: 'harvests' | 'orders' | 'animal_collections' | 'coolant_flushes';
    target: number;
    label: string;
  };
  reward: {
    coins: number;
    gems: number;
    xp: number;
  };
}

const CHALLENGE_POOL: Array<Omit<DailyClimateChallenge, 'id' | 'dateKey'>> = [
  {
    title: 'Solar Flare Harvest',
    description: 'High UV index accelerates ripening while parching topsoil across the valley.',
    climateModifier: {
      id: 'solar_flare',
      label: 'Solar Surge (+25% Yield, +15% Water Drain)',
      summary: 'Warm gusts boost crop value, but keep irrigation troughs topped off.',
      yieldMultiplier: 1.25,
      waterDrainMultiplier: 1.15,
    },
    targetGoal: {
      metric: 'harvests',
      target: 12,
      label: 'Harvest 12 crops or maintain 55–75% moisture sweet spot',
    },
    reward: { coins: 180, gems: 3, xp: 90 },
  },
  {
    title: 'Monsoon Caravan Surge',
    description: 'Steady valley rains hydrate pastures while regional buyers rush for fresh crates.',
    climateModifier: {
      id: 'monsoon_surge',
      label: 'Valley Rain (-20% Water Drain, +15% Order Bonus)',
      summary: 'Natural rainfall keeps soil lush; prioritize caravan dispatches.',
      yieldMultiplier: 1.15,
      waterDrainMultiplier: 0.8,
    },
    targetGoal: {
      metric: 'orders',
      target: 3,
      label: 'Fulfill 3 Caravan Orders before midnight UTC',
    },
    reward: { coins: 220, gems: 4, xp: 110 },
  },
  {
    title: 'Dawn Frost Sanctuary Watch',
    description: 'Crisp morning air energizes livestock and sharpens artisan dairy & wool output.',
    climateModifier: {
      id: 'dawn_frost',
      label: 'Crisp Frost (+20% Animal Output, +10% Coolant Efficiency)',
      summary: 'Keep herds fed and barns stocked during the cold front.',
      yieldMultiplier: 1.2,
      waterDrainMultiplier: 0.9,
    },
    targetGoal: {
      metric: 'animal_collections',
      target: 6,
      label: 'Collect 6 animal goods from pens & pastures',
    },
    reward: { coins: 200, gems: 3, xp: 100 },
  },
  {
    title: 'Geothermal Pressure Spike',
    description: 'Subterranean heat warms the soil bed—flush overheated plots to lock in bumper yields.',
    climateModifier: {
      id: 'geothermal_spike',
      label: 'Geothermal Heat (+30% Growth Pace, Monitor Overclocks)',
      summary: 'Watch for overheated plots and use Coolant Flush when needed.',
      yieldMultiplier: 1.3,
      waterDrainMultiplier: 1.25,
    },
    targetGoal: {
      metric: 'coolant_flushes',
      target: 2,
      label: 'Complete 2 Coolant Flushes or 10 Golden Hour harvests',
    },
    reward: { coins: 240, gems: 5, xp: 120 },
  },
  {
    title: 'Emerald Equinox Festival',
    description: 'Balanced daylight and gentle breezes create ideal conditions across every biome.',
    climateModifier: {
      id: 'emerald_equinox',
      label: 'Equinox Balance (+20% All Yields, -10% Water Drain)',
      summary: 'Optimal farming window—expand plots and ship high-tier crates.',
      yieldMultiplier: 1.2,
      waterDrainMultiplier: 0.9,
    },
    targetGoal: {
      metric: 'harvests',
      target: 15,
      label: 'Harvest 15 crops during the Equinox window',
    },
    reward: { coins: 260, gems: 5, xp: 130 },
  },
];

function hashDateKey(dateKey: string): number {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function buildDailyClimateChallenge(date = new Date()): DailyClimateChallenge {
  const dateKey = date.toISOString().slice(0, 10);
  const seed = hashDateKey(dateKey);
  const template = CHALLENGE_POOL[seed % CHALLENGE_POOL.length];

  return {
    id: `climate_${dateKey}_${template.climateModifier.id}`,
    dateKey,
    ...template,
  };
}

export async function GET() {
  const now = new Date();
  const challenge = buildDailyClimateChallenge(now);

  return NextResponse.json(
    {
      status: 'ok',
      service: 'meadowlands-live-api',
      timestamp: now.toISOString(),
      dateKey: challenge.dateKey,
      challenge,
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
      },
    }
  );
}
