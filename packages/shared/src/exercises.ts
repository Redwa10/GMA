export type MuscleGroupId =
  | "back"
  | "chest"
  | "legs"
  | "shoulders"
  | "arms"
  | "core";

export interface LocalizedText {
  en: string;
  am: string;
}

export type ExerciseDifficulty = "beginner" | "intermediate";

export interface ExerciseGuideItem {
  id: string;
  muscleGroup: MuscleGroupId;
  name: LocalizedText;
  machineLabel: LocalizedText;
  targetMuscles: LocalizedText;
  difficulty: ExerciseDifficulty;
  cues: [LocalizedText, LocalizedText, LocalizedText];
  commonMistake: LocalizedText;
}

export interface MuscleGroupMeta {
  id: MuscleGroupId;
  label: LocalizedText;
  icon: string;
}

export const MUSCLE_GROUPS: readonly MuscleGroupMeta[] = [
  { id: "back", label: { en: "Back", am: "ጀርባ" }, icon: "accessibility_new" },
  { id: "chest", label: { en: "Chest", am: "ደረት" }, icon: "fitness_center" },
  { id: "legs", label: { en: "Legs", am: "እግር" }, icon: "directions_run" },
  { id: "shoulders", label: { en: "Shoulders", am: "ትከሻ" }, icon: "sports_gymnastics" },
  { id: "arms", label: { en: "Arms", am: "ክንድ" }, icon: "exercise" },
  { id: "core", label: { en: "Core", am: "ሆድ" }, icon: "self_improvement" },
] as const;

/**
 * Convention-over-configuration image path for 2-panel (Start / Finish) .webp exercise artwork.
 * Dropping `<id>.webp` into `apps/web/public/exercises/` automatically activates the illustration.
 */
export function getExerciseImageSrc(id: string): string {
  return `/exercises/${id}.webp`;
}

export const EXERCISE_GUIDE_CATALOG: readonly ExerciseGuideItem[] = [
  // ── BACK (4) ──────────────────────────────────────────────────────────────
  {
    id: "lat-pulldown",
    muscleGroup: "back",
    name: { en: "Lat Pulldown", am: "ላት ፑልዳውን" },
    machineLabel: {
      en: "Machine: Lat Pulldown",
      am: "ማሽን፡ ላት ፑልዳውን",
    },
    targetMuscles: {
      en: "Lats & Upper Back",
      am: "ላትስ እና የላይኛው ጀርባ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Adjust the thigh pad snug against your legs and grip the bar slightly wider than shoulder width.",
        am: "የጭን መያዣውን በእግርዎ ላይ ያስተካክሉና ብረቱን ከትከሻዎ ትንሽ ሰፋ አድርገው ይያዙ።",
      },
      {
        en: "Pull the bar smoothly down to your upper chest by driving your elbows toward your ribs.",
        am: "ክርኖችዎን ወደ ጎድንዎ በማውረድ ብረቱን ወደ ላይኛው ደረትዎ በቀስታ ይሳቡ።",
      },
      {
        en: "Control the bar all the way back up until your arms fully extend without shrugging.",
        am: "እጆችዎ ሙሉ በሙሉ እስኪዘረጉ ድረስ ብረቱን በቁጥጥር ወደ ላይ ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Swinging your torso far back using momentum instead of keeping your chest tall.",
      am: "ደረትዎን ቀጥ ከማድረግ ይልቅ ሰውነትዎን ወደ ኋላ በማወዛወዝ መሳብ።",
    },
  },
  {
    id: "seated-cable-row",
    muscleGroup: "back",
    name: { en: "Seated Cable Row", am: "ሲትድ ኬብል ሮው" },
    machineLabel: {
      en: "Machine: Seated Cable Row",
      am: "ማሽን፡ ሲትድ ኬብል ሮው",
    },
    targetMuscles: {
      en: "Mid-Back & Rhomboids",
      am: "መካከለኛ ጀርባ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Brace your feet on the footrests with a slight bend in your knees and sit tall.",
        am: "እግሮችዎን በመደገፊያው ላይ ያድርጉ፣ ጉልበትዎን ትንሽ አጥፈው ቀጥ ብለው ይቀመጡ።",
      },
      {
        en: "Pull the V-handle toward your lower ribs while squeezing your shoulder blades together.",
        am: "ትከሻዎችዎን ወደ ኋላ በመጭመቅ መያዣውን ወደ ሆድዎ አቅጣጫ ይሳቡ።",
      },
      {
        en: "Pause for a second at your torso, then extend your arms forward under control.",
        am: "ለአንድ ሰከንድ ይቆዩና እጆችዎን በቀስታ ወደ ፊት ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Rounding your lower back forward at the start of each rep.",
      am: "በእያንዳንዱ ድግግሞሽ መጀመሪያ ላይ የታችኛው ጀርባዎን ወደ ፊት ማጎንበስ።",
    },
  },
  {
    id: "single-arm-dumbbell-row",
    muscleGroup: "back",
    name: { en: "Single-Arm Dumbbell Row", am: "ባለአንድ እጅ ዳምቤል ሮው" },
    machineLabel: {
      en: "Equipment: Dumbbell & Flat Bench",
      am: "መሣሪያ፡ ዳምቤል እና ጠፍጣፋ ቤንች",
    },
    targetMuscles: {
      en: "Lats & Mid-Back",
      am: "ላትስ እና መካከለኛ ጀርባ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Place one knee and hand firmly on the bench with your back flat and parallel to the floor.",
        am: "አንድ ጉልበት እና እጅ በቤንቹ ላይ አድርገው ጀርባዎን ቀጥ ያድርጉ።",
      },
      {
        en: "Row the dumbbell back toward your hip, keeping your elbow close to your side.",
        am: "ክርንዎን ከሰውነትዎ ጋር አቅርበው ዳምቤሉን ወደ ወገብዎ ይሳቡ።",
      },
      {
        en: "Lower the weight slowly to a full stretch before starting the next rep.",
        am: "ክብደቱን በቀስታ ወደ ታች አውርደው ሙሉ ዝርጋታ ካገኙ በኋላ ይድገሙ።",
      },
    ],
    commonMistake: {
      en: "Twisting your shoulders open to yank a weight that is too heavy.",
      am: "ከባድ ክብደት ለማንሳት ትከሻዎን እና ወገብዎን ማዞር።",
    },
  },
  {
    id: "assisted-pull-up",
    muscleGroup: "back",
    name: { en: "Assisted Pull-Up", am: "አሲስትድ ፑል-አፕ" },
    machineLabel: {
      en: "Machine: Assisted Pull-Up",
      am: "ማሽን፡ አሲስትድ ፑል-አፕ",
    },
    targetMuscles: {
      en: "Lats, Upper Back & Biceps",
      am: "ላትስ፣ የላይኛው ጀርባ እና ባይሴፕስ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Select counterweight (more weight = more help), step onto the knee pad, and grip the wide handles.",
        am: "የእገዛ ክብደት ይምረጡ (ብዙ ክብደት = ብዙ እገዛ)፣ በመደገፊያው ላይ ቆመው መያዣዎቹን ይያዙ።",
      },
      {
        en: "Pull your chest up toward the handles until your chin clears your hands.",
        am: "አገጭዎ ከእጆችዎ እስኪያልፍ ድረስ ደረትዎን ወደ ላይ ይሳቡ።",
      },
      {
        en: "Lower yourself slowly for 2–3 seconds to a controlled hang.",
        am: "ለ2–3 ሰከንድ በቁጥጥር ወደ ታች ይውረዱ።",
      },
    ],
    commonMistake: {
      en: "Stopping halfway down instead of extending through the full range of motion.",
      am: "ሙሉ በሙሉ ወደ ታች ሳይወርዱ ግማሽ መንገድ ላይ መቆም።",
    },
  },

  // ── CHEST (4) ─────────────────────────────────────────────────────────────
  {
    id: "flat-barbell-bench-press",
    muscleGroup: "chest",
    name: { en: "Flat Barbell Bench Press", am: "ጠፍጣፋ ባርቤል ቤንች ፕሬስ" },
    machineLabel: {
      en: "Equipment: Barbell & Flat Bench",
      am: "መሣሪያ፡ ባርቤል እና ጠፍጣፋ ቤንች",
    },
    targetMuscles: {
      en: "Mid-Chest, Front Shoulders & Triceps",
      am: "መካከለኛ ደረት፣ ትከሻ እና ትራይሴፕስ",
    },
    difficulty: "intermediate",
    cues: [
      {
        en: "Lie with eyes under the bar, feet flat on the floor, and shoulder blades pinched into the bench.",
        am: "ዓይኖችዎ ከባሩ ስር እንዲሆኑ ይተኙ፣ እግርዎን መሬት ላይ አጽንተው ትከሻዎን ወደ ቤንቹ ይጫኑ።",
      },
      {
        en: "Lower the bar with control to your mid-chest with elbows angled about 45° from your torso.",
        am: "ክርኖችዎን በ45° አቅጣጫ አድርገው ባሩን ወደ መካከለኛ ደረትዎ በቀስታ ያውርዱ።",
      },
      {
        en: "Press the bar back up in a slight arc over your shoulders while keeping your glutes on the bench.",
        am: "ዳሌዎን ከቤንቹ ሳያነሱ ባሩን ወደ ላይ ይግፉ።",
      },
    ],
    commonMistake: {
      en: "Bouncing the bar off your chest or flaring your elbows straight out at 90°.",
      am: "ባሩን ደረትዎ ላይ ማንጠር ወይም ክርኖችዎን ሙሉ በሙሉ ወደ ጎን (90°) መዘርጋት።",
    },
  },
  {
    id: "incline-dumbbell-press",
    muscleGroup: "chest",
    name: { en: "Incline Dumbbell Press", am: "ኢንክላይን ዳምቤል ፕሬስ" },
    machineLabel: {
      en: "Equipment: Dumbbells & Incline Bench",
      am: "መሣሪያ፡ ዳምቤል እና ዘንበል ያለ ቤንች",
    },
    targetMuscles: {
      en: "Upper Chest & Front Shoulders",
      am: "የላይኛው ደረት እና የፊት ትከሻ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Set the bench to a 30° incline and plant both feet firmly on the floor.",
        am: "ቤንቹን በ30° ዘንበል አድርገው ያስተካክሉና እግሮችዎን መሬት ላይ ያጽኑ።",
      },
      {
        en: "Lower the dumbbells beside your upper chest with elbows slightly tucked.",
        am: "ክርኖችዎን ትንሽ ወደ ውስጥ አድርገው ዳምቤሎቹን ወደ ላይኛው ደረትዎ ጎን ያውርዱ።",
      },
      {
        en: "Press both dumbbells upward until they nearly meet above your upper chest.",
        am: "ዳምቤሎቹን ከላይኛው ደረትዎ በላይ እስኪቀራረቡ ድረስ ወደ ላይ ይግፉ።",
      },
    ],
    commonMistake: {
      en: "Setting the bench too steep (60°+), which shifts work away from chest onto shoulders.",
      am: "ቤንቹን ከመጠን በላይ ቀጥ ማድረግ (60°+)፤ ይህ ጫናውን ከደረት ወደ ትከሻ ይወስዳል።",
    },
  },
  {
    id: "chest-press-machine",
    muscleGroup: "chest",
    name: { en: "Chest Press Machine", am: "ቼስት ፕሬስ ማሽን" },
    machineLabel: {
      en: "Machine: Seated Chest Press",
      am: "ማሽን፡ ሲትድ ቼስት ፕሬስ",
    },
    targetMuscles: {
      en: "Chest & Triceps",
      am: "ደረት እና ትራይሴፕስ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Adjust seat height so the handles line up with the middle of your chest.",
        am: "መያዣዎቹ ከመካከለኛ ደረትዎ ጋር እንዲስተካከሉ የመቀመጫውን ከፍታ ያስተካክሉ።",
      },
      {
        en: "Keep your head and upper back against the pad and press smoothly forward.",
        am: "ጭንቅላትዎን እና ጀርባዎን በመደገፊያው ላይ አድርገው ወደ ፊት ይግፉ።",
      },
      {
        en: "Return the handles slowly without letting the weight stack slam.",
        am: "ክብደቱ ሳይጋጭ መያዣዎቹን በቀስታ ወደ ኋላ ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Locking out elbows violently or letting your shoulders roll forward off the pad.",
      am: "ክርኖችዎን በኃይል መቆለፍ ወይም ትከሻዎችዎን ከመደገፊያው ወደ ፊት ማንሳት።",
    },
  },
  {
    id: "pec-deck-fly",
    muscleGroup: "chest",
    name: { en: "Pec Deck Fly", am: "ፔክ ዴክ ፍላይ" },
    machineLabel: {
      en: "Machine: Pec Deck Fly",
      am: "ማሽን፡ ፔክ ዴክ ፍላይ",
    },
    targetMuscles: {
      en: "Inner & Outer Chest",
      am: "ውስጣዊ እና ውጫዊ ደረት",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Sit tall with handles aligned at chest height and maintain a soft bend in your elbows.",
        am: "ቀጥ ብለው ይቀመጡ፣ መያዣዎቹን በደረትዎ ትይዩ አድርገው ክርንዎን ትንሽ ያጥፉ።",
      },
      {
        en: "Sweep both arms together in a hugging arc and squeeze your chest in the center.",
        am: "እንደ ማቀፍ እንቅስቃሴ እጆችዎን ወደ መሃል አቀራርበው ደረትዎን ይጭመቁ።",
      },
      {
        en: "Open your arms slowly back to a comfortable chest stretch.",
        am: "ደረትዎ በምቾት እስኪዘረጋ ድረስ እጆችዎን በቀስታ ወደ ጎን ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Letting the arms pull too far behind your shoulders, straining the front shoulder joint.",
      am: "እጆችዎን ከትከሻዎ በላይ ወደ ኋላ በመልቀቅ የትከሻ መገጣጠሚያን መጫን።",
    },
  },

  // ── LEGS (4) ──────────────────────────────────────────────────────────────
  {
    id: "leg-press",
    muscleGroup: "legs",
    name: { en: "45° Leg Press", am: "ሌግ ፕሬስ (45°)" },
    machineLabel: {
      en: "Machine: Leg Press",
      am: "ማሽን፡ ሌግ ፕሬስ",
    },
    targetMuscles: {
      en: "Quads & Glutes",
      am: "የፊት ጭን እና ዳሌ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Place feet shoulder-width apart near the middle of the sled and release the safety stops.",
        am: "እግሮችዎን በትከሻዎ ስፋት በመደገፊያው መሃል ላይ አድርገው መቆለፊያውን ይልቀቁ።",
      },
      {
        en: "Lower the platform under control until knees reach about 90° without lifting your lower back.",
        am: "የታችኛው ጀርባዎ ከመቀመጫው ሳይነሳ ጉልበቶችዎ 90° እስኪሆኑ ድረስ በቀስታ ያውርዱ።",
      },
      {
        en: "Drive through your whole foot to press back up, stopping just short of locking your knees.",
        am: "ጉልበትዎን ሙሉ በሙሉ ሳይቆልፉ በሙሉ እግርዎ ወደ ላይ ይግፉ።",
      },
    ],
    commonMistake: {
      en: "Locking knees completely straight at the top or letting your lower back curl off the pad.",
      am: "ከላይ ጉልበቶችን ሙሉ በሙሉ መቆለፍ ወይም ከታች ዳሌን ከመቀመጫው ማንሳት።",
    },
  },
  {
    id: "barbell-back-squat",
    muscleGroup: "legs",
    name: { en: "Barbell Back Squat", am: "ባርቤል ባክ ስኳት" },
    machineLabel: {
      en: "Equipment: Barbell & Squat Rack",
      am: "መሣሪያ፡ ባርቤል እና ስኳት ራክ",
    },
    targetMuscles: {
      en: "Quads, Glutes & Core",
      am: "ጭን፣ ዳሌ እና ሆድ",
    },
    difficulty: "intermediate",
    cues: [
      {
        en: "Rest the bar across your upper back (not your neck), brace your core, and set feet shoulder-width.",
        am: "ባሩን ከአንገትዎ ሳይሆን ከላይኛው ጀርባዎ ላይ አድርገው ሆድዎን ያጥብቁ።",
      },
      {
        en: "Sit hips back and down while tracking your knees in line with your toes.",
        am: "ጉልበቶችዎን ከእግር ጣቶችዎ አቅጣጫ ጋር በማስተካከል ወደ ኋላ እና ታች ይቀመጡ።",
      },
      {
        en: "Push the floor away evenly through your mid-foot to stand tall.",
        am: "በሙሉ እግርዎ መሬቱን በመግፋት ቀጥ ብለው ይነሱ።",
      },
    ],
    commonMistake: {
      en: "Letting knees cave inward or heels lift off the floor during the descent.",
      am: "በመውረድ ጊዜ ጉልበቶችን ወደ ውስጥ ማጥመም ወይም ተረከዝን ከመሬት ማንሳት።",
    },
  },
  {
    id: "romanian-deadlift",
    muscleGroup: "legs",
    name: { en: "Romanian Deadlift", am: "ሮማኒያን ዴድሊፍት" },
    machineLabel: {
      en: "Equipment: Barbell or Dumbbells",
      am: "መሣሪያ፡ ባርቤል ወይም ዳምቤል",
    },
    targetMuscles: {
      en: "Hamstrings & Glutes",
      am: "የኋላ ጭን እና ዳሌ",
    },
    difficulty: "intermediate",
    cues: [
      {
        en: "Hold the weight in front of your thighs with a slight, fixed bend in your knees.",
        am: "ጉልበትዎን ትንሽ አጥፈው ክብደቱን ከጭንዎ ፊት ይያዙ።",
      },
      {
        en: "Push your hips straight back while sliding the weight close along your legs until you feel a hamstring stretch.",
        am: "ክብደቱን ከእግርዎ ሳያርቁ የኋላ ጭንዎ እስኪወጠር ድረስ ዳሌዎን ወደ ኋላ ይግፉ።",
      },
      {
        en: "Drive your hips forward and squeeze your glutes to return upright.",
        am: "ዳሌዎን ወደ ፊት በመግፋት ቀጥ ብለው ይመለሱ።",
      },
    ],
    commonMistake: {
      en: "Rounding your spine to reach the floor instead of hinging at the hips.",
      am: "ከዳሌ መታጠፍ ፋንታ መሬት ለመንካት ጀርባዎን ማጎንበስ።",
    },
  },
  {
    id: "seated-leg-curl",
    muscleGroup: "legs",
    name: { en: "Seated Leg Curl", am: "ሲትድ ሌግ ከርል" },
    machineLabel: {
      en: "Machine: Seated Leg Curl",
      am: "ማሽን፡ ሲትድ ሌግ ከርል",
    },
    targetMuscles: {
      en: "Hamstrings",
      am: "የኋላ ጭን (ሃምስትሪንግ)",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Align your knees with the machine's pivot point and lock the lap pad snugly over your thighs.",
        am: "ጉልበትዎን ከማሽኑ መዞሪያ ነጥብ ጋር ያስተካክሉና የጭን መያዣውን ያጥብቁ።",
      },
      {
        en: "Curl your heels smoothly down and under the seat, squeezing the back of your thighs.",
        am: "ተረከዝዎን ወደ መቀመጫው ስር በቀስታ በማጠፍ የኋላ ጭንዎን ይጭመቁ።",
      },
      {
        en: "Extend your legs back up slowly without letting the weight stack bounce.",
        am: "ክብደቱ ሳይጋጭ እግሮችዎን በቀስታ ወደ መጀመሪያው ቦታ ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Using jerky momentum or lifting your hips off the seat.",
      am: "በፍጥነት ማወዛወዝ ወይም ዳሌዎን ከመቀመጫው ማንሳት።",
    },
  },

  // ── SHOULDERS (3) ─────────────────────────────────────────────────────────
  {
    id: "dumbbell-shoulder-press",
    muscleGroup: "shoulders",
    name: { en: "Dumbbell Shoulder Press", am: "ዳምቤል ትከሻ ፕሬስ" },
    machineLabel: {
      en: "Equipment: Dumbbells & Upright Bench",
      am: "መሣሪያ፡ ዳምቤል እና ቀጥ ያለ ቤንች",
    },
    targetMuscles: {
      en: "Front & Side Shoulders, Triceps",
      am: "የፊት እና የጎን ትከሻ፣ ትራይሴፕስ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Sit tall against the back pad with dumbbells at ear level and elbows slightly forward of your shoulders.",
        am: "ጀርባዎን አስደግፈው ይቀመጡ፤ ዳምቤሎቹን በጆሮዎ ትይዩ አድርገው ክርንዎን ትንሽ ወደ ፊት ያድርጉ።",
      },
      {
        en: "Press both dumbbells straight overhead until arms are extended without shrugging.",
        am: "ትከሻዎን ሳይሰበስቡ ዳምቤሎቹን ቀጥ ብለው ወደ ላይ ይግፉ።",
      },
      {
        en: "Lower slowly back to ear level while keeping your ribcage braced.",
        am: "ሆድዎን አጥብቀው ዳምቤሎቹን በቀስታ ወደ ጆሮዎ ትይዩ ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Arching your lower back heavily to push weights overhead.",
      am: "ክብደቱን ወደ ላይ ለመግፋት የታችኛው ጀርባዎን ከመጠን በላይ ማጠፍ።",
    },
  },
  {
    id: "dumbbell-lateral-raise",
    muscleGroup: "shoulders",
    name: { en: "Dumbbell Lateral Raise", am: "ዳምቤል ላተራል ሬይዝ" },
    machineLabel: {
      en: "Equipment: Light Dumbbells",
      am: "መሣሪያ፡ ቀላል ዳምቤል",
    },
    targetMuscles: {
      en: "Side Shoulders (Lateral Delts)",
      am: "የጎን ትከሻ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Stand tall holding light dumbbells at your sides with a soft bend in your elbows.",
        am: "ቀጥ ብለው ይቁሙ፤ ቀላል ዳምቤሎችን በጎንዎ ይዘው ክርንዎን ትንሽ ያጥፉ።",
      },
      {
        en: "Raise your arms out to your sides until your hands reach shoulder height.",
        am: "እጆችዎ የትከሻዎን ከፍታ እስኪደርሱ ድረስ ወደ ጎን ያንሱ።",
      },
      {
        en: "Lower slowly for 2 seconds while keeping your traps relaxed.",
        am: "ለ2 ሰከንድ በቀስታ ወደ ታች ያውርዱ።",
      },
    ],
    commonMistake: {
      en: "Using heavy weights and swinging your hips or shrugging your neck.",
      am: "ከባድ ክብደት በመጠቀም ወገብዎን ማወዛወዝ ወይም አንገትዎን መወጠር።",
    },
  },
  {
    id: "cable-face-pull",
    muscleGroup: "shoulders",
    name: { en: "Cable Face Pull", am: "ኬብል ፌስ ፑል" },
    machineLabel: {
      en: "Machine: High Cable & Rope",
      am: "ማሽን፡ ከፍተኛ ኬብል እና ገመድ",
    },
    targetMuscles: {
      en: "Rear Shoulders & Upper Back",
      am: "የኋላ ትከሻ እና የላይኛው ጀርባ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Set the pulley at forehead height, grip the rope ends with thumbs pointing back, and step back.",
        am: "ኬብሉን በግንባርዎ ከፍታ ያስተካክሉ፣ ገመዱን ይዘው አንድ እርምጃ ወደ ኋላ ይበሉ።",
      },
      {
        en: "Pull the rope toward your forehead while separating your hands and keeping elbows high.",
        am: "ክርኖችዎን ከፍ አድርገው እጆችዎን እየከፈቱ ገመዱን ወደ ግንባርዎ ይሳቡ።",
      },
      {
        en: "Hold the rear-shoulder squeeze for 1 second, then extend smoothly forward.",
        am: "ለ1 ሰከንድ ከያዙ በኋላ እጆችዎን በቀስታ ወደ ፊት ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Pulling down toward your chest with dropped elbows instead of high toward your face.",
      am: "ክርንዎን ዝቅ አድርገው ወደ ደረት መሳብ (ወደ ፊትዎ ከፍ አድርገው መሳብ አለብዎት)።",
    },
  },

  // ── ARMS (3) ──────────────────────────────────────────────────────────────
  {
    id: "cable-tricep-pushdown",
    muscleGroup: "arms",
    name: { en: "Cable Tricep Pushdown", am: "ኬብል ትራይሴፕ ፑሽዳውን" },
    machineLabel: {
      en: "Machine: High Cable & Bar/Rope",
      am: "ማሽን፡ ከፍተኛ ኬብል እና ባር/ገመድ",
    },
    targetMuscles: {
      en: "Triceps (Back of Arms)",
      am: "ትራይሴፕስ (የኋላ ክንድ)",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Stand close to the high cable, pin your elbows tightly to your ribs, and lean slightly forward.",
        am: "ከኬብሉ አጠገብ ቆመው ክርኖችዎን ከጎድንዎ ጋር ያጣብቁ።",
      },
      {
        en: "Push the bar or rope straight down until your arms fully straighten and squeeze your triceps.",
        am: "እጆችዎ ሙሉ በሙሉ እስኪዘረጉ ድረስ ወደ ታች ይግፉ።",
      },
      {
        en: "Let your forearms rise back up to 90° without letting your elbows drift forward.",
        am: "ክርኖችዎን ሳያንቀሳቅሱ የታችኛው እጅዎን እስከ 90° በቀስታ ወደ ላይ ይመልሱ።",
      },
    ],
    commonMistake: {
      en: "Flaring elbows outward and pressing down with body weight instead of isolating the triceps.",
      am: "ክርኖችን ወደ ጎን ከፍቶ በሰውነት ክብደት ወደ ታች መጫን።",
    },
  },
  {
    id: "dumbbell-bicep-curl",
    muscleGroup: "arms",
    name: { en: "Dumbbell Bicep Curl", am: "ዳምቤል ባይሴፕ ከርል" },
    machineLabel: {
      en: "Equipment: Dumbbells",
      am: "መሣሪያ፡ ዳምቤል",
    },
    targetMuscles: {
      en: "Biceps (Front of Arms)",
      am: "ባይሴፕስ (የፊት ክንድ)",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Stand tall with palms facing forward and elbows pinned gently at your sides.",
        am: "ቀጥ ብለው ይቁሙ፤ መዳፍዎን ወደ ፊት አዙረው ክርኖችዎን በጎንዎ ያጽኑ።",
      },
      {
        en: "Curl the dumbbells up toward your shoulders by bending only at the elbows.",
        am: "ክርንዎን ብቻ በማጠፍ ዳምቤሎቹን ወደ ትከሻዎ ያንሱ።",
      },
      {
        en: "Lower slowly to full arm extension without swinging your torso.",
        am: "ሰውነትዎን ሳያወዛውዙ እጆችዎን በቀስታ ወደ ታች ይዘርጉ።",
      },
    ],
    commonMistake: {
      en: "Swinging your lower back to launch the dumbbells upward.",
      am: "ዳምቤሎቹን ለማንሳት ጀርባዎን ወደ ኋላ ማወዛወዝ።",
    },
  },
  {
    id: "overhead-cable-tricep-extension",
    muscleGroup: "arms",
    name: { en: "Overhead Cable Tricep Extension", am: "ኦቨርሄድ ኬብል ትራይሴፕ ኤክስቴንሽን" },
    machineLabel: {
      en: "Machine: Cable Stack & Rope",
      am: "ማሽን፡ ኬብል ስታክ እና ገመድ",
    },
    targetMuscles: {
      en: "Triceps Long Head",
      am: "ትራይሴፕስ",
    },
    difficulty: "intermediate",
    cues: [
      {
        en: "Face away from the cable stack, hold the rope behind your head, and step into a staggered stance.",
        am: "ጀርባዎን ወደ ኬብሉ አድርገው ገመዱን ከጭንቅላትዎ ኋላ ይያዙና ሚዛንዎን ያስተካክሉ።",
      },
      {
        en: "Keep elbows pointed forward and extend your forearms smoothly up and forward.",
        am: "ክርኖችዎን ወደ ፊት አቅጣጫ አጽንተው እጆችዎን ወደ ፊት እና ላይ ይዘርጉ።",
      },
      {
        en: "Control the return until your hands drop behind your head for a deep tricep stretch.",
        am: "እጆችዎ ከጭንቅላትዎ ኋላ እስኪመለሱ ድረስ በቀስታ ይቆጣጠሩ።",
      },
    ],
    commonMistake: {
      en: "Letting elbows flare wide apart instead of keeping them framed near your head.",
      am: "ክርኖችዎን ወደ ጎን በሰፊው መክፈት።",
    },
  },

  // ── CORE (3) ──────────────────────────────────────────────────────────────
  {
    id: "forearm-plank",
    muscleGroup: "core",
    name: { en: "Forearm Plank", am: "ፎርአርም ፕላንክ" },
    machineLabel: {
      en: "Equipment: Exercise Mat",
      am: "መሣሪያ፡ የስፖርት ምንጣፍ",
    },
    targetMuscles: {
      en: "Deep Core & Abs",
      am: "የሆድ ጡንቻ (ኮር)",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Place elbows directly under your shoulders and step feet back into a straight line.",
        am: "ክርኖችዎን ከትከሻዎ ስር አድርገው ሰውነትዎን በቀጥታ መስመር ይዘርጉ።",
      },
      {
        en: "Brace your abs, squeeze your glutes, and keep your gaze toward the mat.",
        am: "ሆድዎን እና ዳሌዎን አጥብቀው ወደ ምንጣፉ ይመልከቱ።",
      },
      {
        en: "Breathe steadily for 20–60 seconds without letting your hips sag.",
        am: "ዳሌዎን ሳያወርዱ በተረጋጋ ትንፋሽ ለ20–60 ሰከንድ ይቆዩ።",
      },
    ],
    commonMistake: {
      en: "Letting your lower back sag toward the floor or hiking hips high up.",
      am: "ወገብዎን ወደ መሬት መልቀቅ ወይም ዳሌዎን ከመጠን በላይ ከፍ ማድረግ።",
    },
  },
  {
    id: "kneeling-cable-crunch",
    muscleGroup: "core",
    name: { en: "Kneeling Cable Crunch", am: "ኒሊንግ ኬብል ክራንች" },
    machineLabel: {
      en: "Machine: High Cable & Rope",
      am: "ማሽን፡ ከፍተኛ ኬብል እና ገመድ",
    },
    targetMuscles: {
      en: "Upper & Lower Abs",
      am: "የሆድ ጡንቻዎች",
    },
    difficulty: "intermediate",
    cues: [
      {
        en: "Kneel facing the high cable and hold the rope ends anchored beside your temples.",
        am: "ከከፍተኛው ኬብል ፊት ተንበርክከው ገመዱን ከግንባርዎ ጎን ይያዙ።",
      },
      {
        en: "Curl your ribs down toward your pelvis by flexing your abs while keeping hips still.",
        am: "ዳሌዎን ሳያንቀሳቅሱ የሆድ ጡንቻዎን በመጭመቅ ደረትዎን ወደ ጉልበትዎ ያጎንብሱ።",
      },
      {
        en: "Rise slowly back up under tension without sitting back onto your heels.",
        am: "ወደ ተረከዝዎ ሳይቀመጡ በቀስታ ወደ ላይ ይመለሱ።",
      },
    ],
    commonMistake: {
      en: "Pulling down with your arms or sitting hips back instead of flexing your spine.",
      am: "ሆድዎን ከማጠፍ ይልቅ በእጅዎ መሳብ ወይም ዳሌዎን ወደ ኋላ ማውረድ።",
    },
  },
  {
    id: "captains-chair-knee-raise",
    muscleGroup: "core",
    name: { en: "Captain's Chair Knee Raise", am: "ካፕቴንስ ቼር ኒ ሬይዝ" },
    machineLabel: {
      en: "Machine: Vertical Knee Raise",
      am: "ማሽን፡ ቨርቲካል ኒ ሬይዝ",
    },
    targetMuscles: {
      en: "Lower Abs & Hip Flexors",
      am: "የታችኛው ሆድ ጡንቻ",
    },
    difficulty: "beginner",
    cues: [
      {
        en: "Rest forearms firmly on the pads, grip the handles, and press your lower back into the backrest.",
        am: "ክንዶችዎን በመደገፊያው ላይ አድርገው መያዣዎቹን ይያዙና ጀርባዎን ያስደግፉ።",
      },
      {
        en: "Lift your bent knees up toward your chest while slightly curling your pelvis upward.",
        am: "ጉልበቶችዎን አጥፈው ወደ ደረትዎ በማንሳት የታችኛውን ሆድዎን ይጭመቁ።",
      },
      {
        en: "Lower your legs slowly until fully controlled without swinging.",
        am: "እግሮችዎን ሳያወዛውዙ በቀስታ ወደ ታች ያውርዱ።",
      },
    ],
    commonMistake: {
      en: "Swinging legs rapidly using momentum and letting shoulders sink into your ears.",
      am: "እግሮችን በፍጥነት ማወዛወዝ እና ትከሻን ወደ ጆሮ መልቀቅ።",
    },
  },
] as const;

export function filterExercises(
  exercises: ReadonlyArray<ExerciseGuideItem>,
  options: {
    muscleGroup?: MuscleGroupId | "all";
    query?: string;
  } = {},
): ExerciseGuideItem[] {
  const group = options.muscleGroup ?? "all";
  const q = (options.query ?? "").trim().toLowerCase();

  return exercises.filter((item) => {
    if (group !== "all" && item.muscleGroup !== group) {
      return false;
    }
    if (!q) return true;
    return (
      item.name.en.toLowerCase().includes(q) ||
      item.name.am.toLowerCase().includes(q) ||
      item.machineLabel.en.toLowerCase().includes(q) ||
      item.machineLabel.am.toLowerCase().includes(q) ||
      item.targetMuscles.en.toLowerCase().includes(q) ||
      item.targetMuscles.am.toLowerCase().includes(q)
    );
  });
}
