import { Value } from '@sinclair/typebox/value';
import { readPlaceholders } from '../server/assets.ts';
import { StoryData } from '../server/schema.ts';
import type { Story } from '../server/story.ts';
import demo from './demo.json';

export const demoStory: Story = { ...Value.Parse(StoryData, demo), images: await readPlaceholders() };
