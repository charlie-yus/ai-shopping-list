
module.exports = async function (request) {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    };

    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
        // client is injected into the global scope in InsForge worker environment
        const client = createClient({
            baseUrl: Deno.env.get('INSFORGE_INTERNAL_URL') || 'http://insforge:7130',
            anonKey: Deno.env.get('ANON_KEY')
        });

        // Fetch items
        const { data: items, error: dbError } = await client.database
            .from('items')
            .select('name, quantity, is_completed')
            .eq('is_completed', false);

        if (dbError) throw dbError;

        if (!items || items.length === 0) {
            return new Response(JSON.stringify({
                analysis: "您的清单目前是空的，快去添加一些物品吧！"
            }), {
                status: 200,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        const listText = items.map(i => `${i.name} (${i.quantity || '1'})`).join(', ');

        // Use AI for analysis
        const { data: aiResponse } = await client.ai.chat.completions.create({
            model: 'openai/gpt-4o',
            messages: [{
                role: 'system',
                content: '你是一个专业的购物助手。基于用户的购物清单，提供简短的建议（2-3句话），如营养搭配、可能遗漏的必需品或省钱策略。语言要亲切。'
            }, {
                role: 'user',
                content: `这是我的清单：${listText}`
            }]
        });

        const analysis = aiResponse?.choices[0].message.content || "无法获取分析建议。";

        return new Response(JSON.stringify({ analysis }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
}
