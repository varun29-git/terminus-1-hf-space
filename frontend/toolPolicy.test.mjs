import { selectToolsForTurn } from './src/lib/toolPolicy.ts';

const available = ['calculate', 'connector', 'run_python', 'web_lookup', 'workspace'];
const ctx = { hasDocs: false, isOffline: false };

const cases = [
  ['What is the capital of France?', []],
  ['hello', []],
  ['Write a short poem about rain.', []],
  ['Write a Python function to reverse a string.', []],
  ['Explain photosynthesis in one sentence.', []],
  ['Summarize the plot of Hamlet in two sentences.', []],
  ['Tell me a joke.', []],
  ['Who are you?', []],
  ['भारत की राजधानी क्या है?', []],
  ['தமிழில் ஒரு சிறு கவிதை எழுதுங்கள்.', []],
  ['¿Cuál es la capital de Francia?', []],
  ['Explain how email works.', []],
  ['2+2', ['calculate']],
  ['what is sin(1) * pi*78**2', ['calculate']],
  ['sin(1)*pi*78^2', ['calculate']],
  ['sqrt(2)', ['calculate']],
  ['2**10', ['calculate']],
  ['log(100)', ['calculate']],
  ['Write a story about pi', []],
  ['Explain how pi is used in math', []],
  ['What is 18% GST on 2450 rupees?', ['calculate']],
  ['2450 रुपये पर 18% GST कितना है?', ['calculate']],
  ["What's the weather in Mumbai?", ['connector']],
  ['मुंबई में मौसम कैसा है?', ['connector']],
  ['Remind me in 10 minutes to drink water.', ['connector']],
  ['Check my calendar tomorrow.', ['connector']],
  ['Send an email to John.', ['connector']],
  ['Save a poem about rain to a file.', ['workspace']],
  ['बारिश पर एक कविता फाइल में सेव करो।', ['workspace']],
  ['Create a website for my bakery.', ['workspace']],
  ['Run this python: print(1+1)', ['run_python']],
  ['Execute the code above.', ['run_python']],
  ['Who won the 2022 World Cup?', ['web_lookup']],
  ['Search the web for the latest iPhone price.', ['web_lookup']],
  ['Read https://example.com and summarize it.', ['web_lookup']],
  ['Calculate 18% GST and save it to a csv file.', ['calculate', 'workspace']],
  ['Check the weather and save a plan to a file.', ['connector', 'workspace']],
];

let failures = 0;
for (const [text, expected] of cases) {
  const got = selectToolsForTurn(text, available, ctx).sort();
  const want = [...expected].sort();
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    failures += 1;
    console.log(`FAIL  ${JSON.stringify(text)}\n      got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);
  }
}
console.log(failures === 0 ? `all ${cases.length} cases passed` : `${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
