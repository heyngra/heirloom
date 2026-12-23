import { emptyStory } from '../editor/new.ts';
import { placeholders } from './embedded.ts';
import type { Story } from './story.ts';

const story = emptyStory('scene', 'picture');
for (const { choices } of Object.values(story.scenes)) choices.forEach(({ otherwise }, index) => (otherwise.icon = `${index + 1}`));

export const starterStory: Story = { ...story, images: placeholders };
