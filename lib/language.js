/** UI, output and persona languages are independent. No model translation of static UI. */
export const LANGUAGES=['zh-CN','en','ja']
export const OUTPUT_LANGUAGES=['input','dsh',...LANGUAGES]
export function normalizeLanguage(value){return /^ja/i.test(value??'')?'ja':/^en/i.test(value??'')?'en':'zh-CN'}
export function inputLanguage(value){return /[\u3040-\u30ff]/u.test(value??'')?'ja':/[\u3400-\u9fff]/u.test(value??'')?'zh-CN':'en'}
export function resolveOutputLanguage(policy={output:'input'},input='',dshLanguage='zh-CN'){
 if(!OUTPUT_LANGUAGES.includes(policy.output))throw new Error('Invalid output language policy')
 if(policy.output==='input')return inputLanguage(input)
 if(policy.output==='dsh')return normalizeLanguage(dshLanguage)
 return policy.output
}
export function outputLanguageInstruction(language){
 if(!LANGUAGES.includes(language))return ''
 const name={'zh-CN':'Simplified Chinese',en:'English',ja:'Japanese'}[language]
 return `Presentation language: ${name}. Write user-facing prose in this language. Preserve JSON keys, enums, IDs, paths, hashes, quotations and original history. This language constraint does not change persona responsibilities, voting contracts, evidence standards or approval policy.`
}
