exports.handler = async function(event) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: headers, body: JSON.stringify({ error: { message: 'Only POST allowed' } }) };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const { provider, model, messages, image, systemPrompt } = body;

    if (provider === 'gemini') {
      const geminiKey = process.env.GEMINI_API_KEY;
      const targetGemini = model || 'gemini-2.5-flash';
      const host = 'generativelanguage.' + 'googleapis.com';
      const path = '/v1beta/models/' + targetGemini + ':generateContent';
      const url = 'https://' + host + path;

      const contents = [];
      for (let i = 0; i < (messages || []).length; i++) {
        const m = messages[i];
        const role = m.role === 'assistant' ? 'model' : 'user';
        const parts = [{ text: m.content }];

        if (i === messages.length - 1 && image && image.startsWith('data:')) {
          const splitIdx = image.indexOf(',');
          const header = image.substring(0, splitIdx);
          const base64Data = image.substring(splitIdx + 1);
          const mimeType = header.replace('data:', '').replace(';base64', '') || 'image/jpeg';
          parts.push({
            inlineData: {
              mimeType: mimeType,
              data: base64Data
            }
          });
        }
        contents.push({ role: role, parts: parts });
      }

      const geminiBody = {
        systemInstruction: {
          parts: [{ text: systemPrompt || 'Ты AliansariGPT.' }]
        },
        contents: contents,
        tools: [{ googleSearch: {} }]
      };

      const gRes = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey
        },
        body: JSON.stringify(geminiBody)
      });

      const gData = await gRes.json();
      if (!gRes.ok) {
        const errMsg = (gData.error && gData.error.message) ? gData.error.message : ('Gemini HTTP ' + gRes.status);
        return { statusCode: gRes.status, headers: headers, body: JSON.stringify({ error: { message: errMsg } }) };
      }

      const candidateParts = gData.candidates && gData.candidates[0] && gData.candidates[0].content && gData.candidates[0].content.parts;
      const replyText = candidateParts ? candidateParts.map(p => p.text || '').join('') : '';
      return { statusCode: 200, headers: headers, body: JSON.stringify({ reply: replyText }) };
    }

    const orKey = process.env.OPENROUTER_API_KEY;
    const orHost = 'openrouter.ai';
    const orUrl = 'https://' + orHost + '/api/v1/chat/completions';

    const orMessages = [{ role: 'system', content: systemPrompt || 'Ты AliansariGPT.' }];
    for (let i = 0; i < (messages || []).length; i++) {
      const m = messages[i];
      if (i === messages.length - 1 && image) {
        orMessages.push({
          role: m.role,
          content: [
            { type: 'text', text: m.content },
            { type: 'image_url', image_url: { url: image } }
          ]
        });
      } else {
        orMessages.push({ role: m.role, content: m.content });
      }
    }

    const orRes = await fetch(orUrl, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + orKey,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://github.io',
        'X-Title': 'AliansariGPT'
      },
      body: JSON.stringify({
        model: model || 'openrouter/free',
        messages: orMessages
      })
    });

    const orData = await orRes.json();
    if (!orRes.ok) {
      const errMsg = (orData.error && orData.error.message) ? orData.error.message : ('OpenRouter HTTP ' + orRes.status);
      return { statusCode: orRes.status, headers: headers, body: JSON.stringify({ error: { message: errMsg } }) };
    }

    const replyText = orData.choices && orData.choices[0] && orData.choices[0].message && orData.choices[0].message.content;
    return { statusCode: 200, headers: headers, body: JSON.stringify({ reply: replyText || '' }) };

  } catch (error) {
    return { statusCode: 500, headers: headers, body: JSON.stringify({ error: { message: error.message || 'Server error' } }) };
  }
};

