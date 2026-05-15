/**
 * Strip/convert Gemma script markers before sending narration to TTS.
 * Gemma writes [pause:800ms], [emphasis]...[/emphasis], etc. for human
 * readability. edge-tts reads them literally, so they must be removed
 * on the Node side before the HTTP call.
 */
export function stripScriptMarkers(text: string): string {
  return text
    // Remove pause markers — TTS service handles natural pacing
    .replace(/\[pause:\d+m?s\]/g, ' ')
    // Unwrap styling tags, keep inner text
    .replace(/\[emphasis\]([\s\S]*?)\[\/emphasis\]/g, '$1')
    .replace(/\[slow\]([\s\S]*?)\[\/slow\]/g, '$1')
    .replace(/\[fast\]([\s\S]*?)\[\/fast\]/g, '$1')
    // Drop any remaining unknown bracket markers
    .replace(/\[[^\]]+\]/g, '')
    // Collapse extra whitespace left by removed markers
    .replace(/  +/g, ' ')
    .trim();
}
