const { test } = require('node:test');
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(__dirname + '/index.html', 'utf8');
const script = html.split('<script>').pop().split('</script>')[0];
new Function(script);
const read = new Function(script.slice(script.indexOf('function geminiError'), script.indexOf("chatForm.addEventListener('submit'")) + '\nreturn readGemini;')();

function packet(parts, finishReason) {
    return 'data: ' + JSON.stringify({modelVersion: 'test-model', candidates: [{content: {parts}, finishReason}]});
}

test('Split Korean text, multiple parts and metadata-only frames', async () => {
    const data = [
        packet([{text: '오늘 저녁 메뉴를 추천해드릴게요.\n1'}, {text: '. 비빔밥'}]),
        packet([{thought: true, text: 'hidden'}, {text: '\n2. 김치찌개'}, {text: '\n3. 카레'}]),
        packet([], 'STOP')
    ].join('\r\n\r\n');
    const body = new ReadableStream({start(controller) {
        for (const byte of Buffer.from(data)) controller.enqueue(Uint8Array.of(byte));
        controller.close();
    }});
    const progress = [];
    const answer = await read(new Response(body), value => progress.push(value));
    assert.equal(answer.text, '오늘 저녁 메뉴를 추천해드릴게요.\n1. 비빔밥\n2. 김치찌개\n3. 카레');
    assert.deepEqual(progress, [answer.text.split('\n2')[0], answer.text]);
    assert.equal(answer.model, 'test-model');
    assert.equal(answer.truncated, false);
});

test('Report truncation instead of marking a partial answer complete', async () => {
    const answer = await read(new Response(packet([{text: '1'}], 'MAX_TOKENS') + '\n\n'), () => {});
    assert.equal(answer.truncated, true);
});

test('Disconnect, quota, filter and empty responses are explicit errors', async () => {
    for (const [body, message] of [
        [packet([{text: '1'}]), /연결이 끊겼습니다/],
        ['data: {"error":{"code":429}}', /한도/],
        [packet([], 'SAFETY'), /중단/],
        [packet([], 'STOP'), /본문/]
    ]) await assert.rejects(read(new Response(body), () => {}), message);
});
