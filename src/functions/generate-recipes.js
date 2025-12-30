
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
        const client = createClient({
            baseUrl: Deno.env.get('INSFORGE_INTERNAL_URL') || 'http://insforge:7130',
            anonKey: Deno.env.get('ANON_KEY')
        });

        // Fetch items that are not completed
        const { data: items, error: dbError } = await client.database
            .from('items')
            .select('name, quantity')
            .eq('is_completed', false);

        if (dbError) throw dbError;

        if (!items || items.length === 0) {
            return new Response(JSON.stringify({
                recipes: [],
                message: "清单是空的，加点食材我再帮你出主意吧！"
            }), {
                status: 200,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        const listText = items.map(i => `${i.name} (${i.quantity || '1'})`).join(', ');

        // Use AI for recipe suggestions
        const { data: aiResponse } = await client.ai.chat.completions.create({
            model: 'openai/gpt-4o',
            messages: [{
                role: 'system',
                content: `你是一个美食博主和主厨。根据用户清单里的食材，推荐3个可以制作的菜肴。
        返回JSON格式：{"recipes": [{"title": "菜名", "description": "简介", "missing": ["缺少的关键食材"]}]}`
            }, {
                role: 'user',
                content: `这是我的清单：${listText}`
            }]
        });

        const content = aiResponse?.choices[0].message.content || '{}';
        const parsed = JSON.parse(content.replace(/```json|```/g, '').trim());

        return new Response(JSON.stringify(parsed), {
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
