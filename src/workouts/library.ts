/**
 * Built-in exercises and ready-made workouts, moved over from Fitness Buddy, plus three with sets and reps.
 * Slugs match the pictures on our server (see pictures.ts): don't rename them.
 */
import type { Exercise, Workout, WorkoutItem } from './model';

export const EXERCISES: Exercise[] = [
  {
    slug: 'jumping-jacks', name: 'Jumping Jacks', category: 'cardio', muscles: ['full-body'],
    description: 'Stand with feet together, arms at sides. Jump while spreading legs and raising arms overhead. Return to start.',
  },
  {
    slug: 'wall-sit', name: 'Wall Sit', category: 'strength', muscles: ['quads', 'glutes'], hold: true,
    description: 'Lean against a wall with knees bent at 90 degrees, as if sitting in an invisible chair. Hold the position.',
  },
  {
    slug: 'push-ups', name: 'Push-Ups', category: 'strength', muscles: ['chest', 'triceps', 'shoulders'],
    description: 'Start in plank position, hands shoulder-width apart. Lower chest to floor, then push back up.',
  },
  {
    slug: 'crunches', name: 'Abdominal Crunches', category: 'strength', muscles: ['abs'],
    description: 'Lie on your back, knees bent. Curl your shoulders toward your knees, engaging your abs. Lower back down.',
  },
  {
    slug: 'step-ups', name: 'Step-Ups', category: 'strength', muscles: ['quads', 'glutes'],
    description: 'Step onto a sturdy chair or bench with one foot, drive up to standing, then step back down. Alternate legs.',
  },
  {
    slug: 'squats', name: 'Squats', category: 'strength', muscles: ['quads', 'glutes', 'hamstrings'],
    description: 'Stand with feet shoulder-width apart. Lower your hips back and down as if sitting. Return to standing.',
  },
  {
    slug: 'tricep-dips', name: 'Tricep Dips', category: 'strength', muscles: ['triceps', 'shoulders'],
    description: 'Place hands on a chair behind you, fingers forward. Lower your body by bending elbows, then push back up.',
  },
  {
    slug: 'plank', name: 'Plank', category: 'strength', muscles: ['core', 'shoulders'], hold: true,
    description: 'Hold a push-up position with arms straight (or on forearms). Keep body in a straight line from head to heels.',
  },
  {
    slug: 'high-knees', name: 'High Knees', category: 'cardio', muscles: ['full-body'],
    description: 'Run in place, driving knees up toward chest as high as possible. Pump arms for momentum.',
  },
  {
    slug: 'lunges', name: 'Lunges', category: 'strength', muscles: ['quads', 'glutes', 'hamstrings'],
    description: 'Step forward with one leg, lowering until both knees are at 90 degrees. Push back to start. Alternate legs.',
  },
  {
    slug: 'push-up-rotation', name: 'Push-Up with Rotation', category: 'strength', muscles: ['chest', 'core', 'shoulders'],
    description: 'Do a push-up, then rotate to one side, extending that arm to the ceiling. Return and repeat on the other side.',
  },
  {
    slug: 'side-plank', name: 'Side Plank', category: 'strength', muscles: ['obliques', 'core'], hold: true, sides: true,
    description: 'Lie on one side, prop yourself up on your forearm. Keep body in a straight line. Hold, then switch sides.',
  },
  {
    slug: 'cat-cow', name: 'Cat-Cow Flow', category: 'yoga', muscles: ['spine', 'core'], hold: true,
    description: 'On hands and knees, alternate between arching your spine up (cat) and dropping your belly while lifting your chest (cow).',
  },
  {
    slug: 'downward-dog', name: 'Downward Dog', category: 'yoga', muscles: ['hamstrings', 'shoulders', 'back'], hold: true,
    description: 'From hands-and-feet, lift hips high creating an inverted V. Press through palms and lengthen hamstrings.',
  },
  {
    slug: 'warrior-ii', name: 'Warrior II', category: 'yoga', muscles: ['legs', 'hips', 'shoulders'], hold: true, sides: true,
    description: 'Step feet wide, bend the front knee, extend arms long at shoulder height, and gaze over the front hand.',
  },
  {
    slug: 'childs-pose', name: 'Child\'s Pose', category: 'yoga', muscles: ['back', 'hips'], hold: true,
    description: 'Kneel, sit hips back toward heels, and stretch arms forward while resting the forehead on the mat.',
  },
  {
    slug: 'seated-forward-fold', name: 'Seated Forward Fold', category: 'yoga', muscles: ['hamstrings', 'back'], hold: true,
    description: 'Sit tall with legs extended, hinge at the hips, and fold forward reaching toward feet while keeping spine long.',
  },
  {
    slug: 'bridge-pose', name: 'Bridge Pose', category: 'yoga', muscles: ['glutes', 'back'], hold: true,
    description: 'Lie on your back with knees bent and feet flat. Press through your feet and lift your hips. Hold, then lower slowly.',
  },
  {
    slug: 'low-lunge-twist', name: 'Low Lunge Twist', category: 'yoga', muscles: ['hips', 'spine'], hold: true, sides: true,
    description: 'Step one foot forward into a low lunge. Hand on the floor inside the front foot, turn your chest and reach the other arm up.',
  },
  {
    slug: 'triangle-pose', name: 'Triangle Pose', category: 'yoga', muscles: ['hamstrings', 'obliques'], hold: true, sides: true,
    description: 'Stand with feet wide and legs straight. Reach one hand toward the front shin and the other to the ceiling.',
  },
  {
    slug: 'seated-spinal-twist', name: 'Seated Spinal Twist', category: 'yoga', muscles: ['spine', 'hips'], hold: true, sides: true,
    description: 'Sit tall, cross one foot over the other leg and gently turn your upper body toward the raised knee.',
  },
  {
    slug: 'supine-spinal-twist', name: 'Lying Spinal Twist', category: 'yoga', muscles: ['spine', 'back'], hold: true, sides: true,
    description: 'Lie on your back, let both knees fall to one side and look the other way. Keep both shoulders on the floor.',
  },
  {
    slug: 'thread-the-needle', name: 'Thread the Needle', category: 'yoga', muscles: ['shoulders', 'back'], hold: true, sides: true,
    description: 'On hands and knees, slide one arm under the other and rest that shoulder and ear on the floor.',
  },
  {
    slug: 'happy-baby-pose', name: 'Happy Baby Pose', category: 'yoga', muscles: ['hips', 'back'], hold: true,
    description: 'Lie on your back, hold the outside of your feet and draw your knees toward your armpits.',
  },
  {
    slug: 'eagle-arms', name: 'Eagle Arms', category: 'yoga', muscles: ['shoulders', 'back'], hold: true, sides: true,
    description: 'Cross your arms in front of you with bent elbows, press the palms together and lift the elbows a little.',
  },
  {
    slug: 'neck-rolls', name: 'Neck Rolls', category: 'yoga', muscles: ['neck'], hold: true,
    description: 'Drop your chin to your chest and slowly roll your head from shoulder to shoulder. Keep it gentle.',
  },
  {
    slug: 'shoulder-shrugs', name: 'Shoulder Shrugs', category: 'yoga', muscles: ['shoulders', 'neck'], hold: true,
    description: 'Lift your shoulders toward your ears, pause, then let them drop and relax.',
  },
  {
    slug: 'savasana', name: 'Savasana', category: 'yoga', muscles: ['full-body'], hold: true,
    description: 'Lie flat on your back, arms at your sides and eyes closed. Let everything go heavy and breathe slowly.',
  },
];

/** Built-in workouts have a fixed id and aren't stored in the database. */
const base = { createdAt: '', updatedAt: '', source: 'manual' as const };

const timed = (
  id: string, name: string, category: string, description: string, workSec: number, restSec: number, slugs: string[],
): Workout => ({ ...base, id, name, category, description, mode: 'timed', workSec, restSec, items: slugs.map((exercise) => ({ exercise })) });

const reps = (exercise: string, sets: number, n: number): WorkoutItem => ({ exercise, sets, reps: n, unit: 'reps' });
const hold = (exercise: string, sets: number, sec: number): WorkoutItem => ({ exercise, sets, reps: sec, unit: 'sec' });

const inSets = (id: string, name: string, category: string, description: string, restSec: number, items: WorkoutItem[]): Workout => ({
  ...base, id, name, category, description, mode: 'sets', workSec: 30, restSec, items,
});

export const BUILT_IN: Workout[] = [
  timed('7-minute-hiit', '7-Minute HIIT', 'hiit', 'The classic: 12 exercises with only your body weight and a chair.',
    30, 10, [
      'jumping-jacks', 'wall-sit', 'push-ups', 'crunches', 'step-ups', 'squats',
      'tricep-dips', 'plank', 'high-knees', 'lunges', 'push-up-rotation', 'side-plank',
    ]),
  timed('core-reset', 'Core Reset Express', 'core', 'Holds and moves in turn to wake up your core.',
    35, 15, [
      'plank', 'crunches', 'push-up-rotation', 'side-plank', 'plank', 'crunches',
      'push-up-rotation', 'side-plank',
    ]),
  timed('lower-body-burn', 'Lower Body Burn', 'strength', 'Glutes, quads and hamstrings, two rounds.',
    40, 20, [
      'squats', 'lunges', 'step-ups', 'wall-sit', 'squats', 'lunges',
      'step-ups', 'wall-sit',
    ]),
  timed('cardio-power-ladder', 'Cardio Power Ladder', 'cardio', 'Fast mix of jumps and planks that gets your pulse up.',
    30, 15, [
      'jumping-jacks', 'high-knees', 'push-ups', 'plank', 'jumping-jacks', 'high-knees',
      'push-up-rotation', 'plank',
    ]),
  timed('gentle-yoga-flow', 'Gentle Yoga Flow', 'yoga', 'Calm floor poses and slow breathing between harder days.',
    45, 15, [
      'childs-pose', 'cat-cow', 'downward-dog', 'warrior-ii', 'seated-forward-fold', 'childs-pose',
    ]),
  inSets('strength-basics', 'Strength Basics', 'strength', 'The big moves for the whole body, no equipment.', 60, [
    reps('squats', 3, 10), reps('push-ups', 3, 10), reps('lunges', 3, 10), hold('plank', 3, 30),
  ]),
  inSets('push-and-core', 'Push and Core', 'strength', 'Chest, arms and core. You need a chair.', 60, [
    reps('push-ups', 3, 10), reps('tricep-dips', 3, 10), reps('crunches', 3, 15), hold('plank', 3, 30),
  ]),
  inSets('strong-legs', 'Strong Legs', 'strength', 'Legs and glutes. You need a chair and a wall.', 60, [
    reps('squats', 3, 12), reps('step-ups', 3, 10), reps('lunges', 3, 10), hold('wall-sit', 3, 30),
  ]),
];
