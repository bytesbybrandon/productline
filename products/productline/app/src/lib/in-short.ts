/** What is wrong in the architecture text and on which line. The advice after the first sentence, such as every statement there is, stands under the text box only. */
export const inShort = (problem: string) => problem.replace(/^((?:"[^"]*"|[^"])*?)\. .*?( \(line \d+\))?$/s, "$1$2");
