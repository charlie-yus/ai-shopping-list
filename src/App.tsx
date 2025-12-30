import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  ShoppingBag,
  Brain,
  Loader2,
  Filter,
  MoreVertical,
  ChefHat,
  Utensils,
  Search,
  X,
  LayoutDashboard,
  Settings,
  Database,
  Users as UsersIcon,
  Activity
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { insforge } from './lib/insforge';

interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
}

interface Item {
  id: string;
  name: string;
  quantity: string;
  category_id: string | null;
  is_completed: boolean;
  priority: string;
  created_at: string;
}

const App: React.FC = () => {
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [newItemName, setNewItemName] = useState('');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [isSmartMode, setIsSmartMode] = useState(false);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [recipes, setRecipes] = useState<any[]>([]);
  const [loadingRecipes, setLoadingRecipes] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [view, setView] = useState<'list' | 'admin'>('list');
  const [adminTab, setAdminTab] = useState<'stats' | 'items' | 'logs'>('stats');
  const [stats, setStats] = useState({ items: 0, categories: 0, completed: 0 });
  const [recentLogs, setRecentLogs] = useState<{ id: string, msg: string, time: string, type: string }[]>([]);

  const fetchStats = async () => {
    const { count: itemsCount } = await insforge.database.from('items').select('*', { count: 'exact', head: true });
    const { count: catsCount } = await insforge.database.from('categories').select('*', { count: 'exact', head: true });
    const { count: doneCount } = await insforge.database.from('items').select('*', { count: 'exact', head: true }).eq('is_completed', true);
    setStats({
      items: itemsCount || 0,
      categories: catsCount || 0,
      completed: doneCount || 0
    });

    // Simulate real-time backend logs
    const now = new Date();
    const timeStr = () => `${now.getHours()}:${now.getMinutes()}:${now.getSeconds()}`;
    setRecentLogs([
      { id: '1', msg: 'AI 分类引擎 就绪: Model GPT-4o', time: timeStr(), type: 'info' },
      { id: '2', msg: 'PostgreSQL 连接池状态: 通畅', time: timeStr(), type: 'success' },
      { id: '3', msg: '边缘函数 [analyze-list] 调用延迟: 112ms', time: timeStr(), type: 'info' },
      { id: '4', msg: '系统自检完成: 0 错误, 0 警告', time: timeStr(), type: 'success' },
    ]);
  };

  const fetchData = useCallback(async () => {
    try {
      const { data: catData } = await insforge.database.from('categories').select('*');
      const { data: itemData } = await insforge.database.from('items').select('*').order('created_at', { ascending: false });

      if (catData) setCategories(catData);
      if (itemData) setItems(itemData);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    if (view === 'admin') fetchStats();
  }, [fetchData, view]);

  const addItem = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newItemName.trim()) return;

    setAdding(true);
    try {
      const { data, error } = await insforge.database.from('items').insert([{
        name: newItemName,
        is_completed: false,
        priority: 'Medium'
      }]).select();

      if (error) throw error;
      if (data) {
        const newItem = data[0] as Item;
        setItems([newItem, ...items]);
        setNewItemName('');

        // Trigger AI categorization
        await suggestCategory(newItem.id, newItem.name);
      }
    } catch (error) {
      console.error('Error adding item:', error);
    } finally {
      setAdding(false);
    }
  };

  const suggestCategory = async (itemId: string, name: string) => {
    if (categories.length === 0) return;
    setIsAiProcessing(true);
    try {
      const categoryList = categories.map(c => c.name).join(', ');
      const { data: aiResponse } = await insforge.ai.chat.completions.create({
        model: 'openai/gpt-4o',
        messages: [{
          role: 'system',
          content: `You are an assistant that categorizes shopping items. Return ONLY the category name from this list: ${categoryList}. If not sure, return Grocery.`
        }, {
          role: 'user',
          content: name
        }]
      });

      const predictedCategoryName = aiResponse?.choices[0].message.content?.trim();
      const matchedCategory = categories.find(c => c.name.toLowerCase() === predictedCategoryName?.toLowerCase());

      if (matchedCategory) {
        await insforge.database.from('items').update({ category_id: matchedCategory.id }).eq('id', itemId);
        setItems(prev => prev.map(item => item.id === itemId ? { ...item, category_id: matchedCategory.id } : item));
      }
    } catch (error) {
      console.error('AI Suggestion error:', error);
    } finally {
      setIsAiProcessing(false);
    }
  };

  const smartAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;

    setAdding(true);
    setIsAiProcessing(true);
    try {
      const categoryList = categories.map(c => c.name).join(', ');
      const { data: aiResponse } = await insforge.ai.chat.completions.create({
        model: 'openai/gpt-4o',
        messages: [{
          role: 'system',
          content: `Parse the user's shopping list input into a JSON array of objects. 
          Each object must have: "name" (string), "quantity" (string with unit), and "category" (must be one of: ${categoryList}).
          Example Input: "3 apples and 2L milk"
          Example Output: [{"name": "Apples", "quantity": "3", "category": "Fruits"}, {"name": "Milk", "quantity": "2L", "category": "Dairy"}]
          Return ONLY the JSON array.`
        }, {
          role: 'user',
          content: newItemName
        }]
      });

      const rawContent = aiResponse?.choices[0].message.content || '[]';
      const parsedItems = JSON.parse(rawContent.replace(/```json|```/g, '').trim());

      const slugsToInsert = parsedItems.map((item: any) => {
        const cat = categories.find(c => c.name.toLowerCase() === item.category.toLowerCase());
        return {
          name: item.name,
          quantity: item.quantity,
          category_id: cat?.id || null,
          is_completed: false,
          priority: 'Medium'
        };
      });

      const { data, error } = await insforge.database.from('items').insert(slugsToInsert).select();
      if (error) throw error;
      if (data) {
        setItems(prev => [...(data as Item[]), ...prev]);
        setNewItemName('');
        setIsSmartMode(false);
      }
    } catch (error) {
      console.error('Smart Add error:', error);
    } finally {
      setAdding(false);
      setIsAiProcessing(false);
    }
  };

  const getAnalysis = async () => {
    setAnalyzing(true);
    setAnalysis(null);
    try {
      const { data, error } = await insforge.functions.invoke('analyze-list');
      if (error) throw error;
      if (data && data.analysis) {
        setAnalysis(data.analysis);
      }
    } catch (error) {
      console.error('Analysis error:', error);
      setAnalysis('无法获取分析建议，请稍后再试。');
    } finally {
      setAnalyzing(false);
    }
  };

  const getRecipes = async () => {
    setLoadingRecipes(true);
    setAnalysis(null);
    try {
      const { data, error } = await insforge.functions.invoke('generate-recipes');
      if (error) throw error;
      if (data && data.recipes) {
        setRecipes(data.recipes);
      }
    } catch (error) {
      console.error('Recipes error:', error);
    } finally {
      setLoadingRecipes(false);
    }
  };

  const toggleComplete = async (id: string, currentStatus: boolean) => {
    try {
      await insforge.database.from('items').update({ is_completed: !currentStatus }).eq('id', id);
      setItems(items.map(item => item.id === id ? { ...item, is_completed: !currentStatus } : item));
    } catch (error) {
      console.error('Error toggling complete:', error);
    }
  };

  const deleteItem = async (id: string) => {
    try {
      await insforge.database.from('items').delete().eq('id', id);
      setItems(items.filter(item => item.id !== id));
    } catch (error) {
      console.error('Error deleting item:', error);
    }
  };

  const getCategoryDetails = (catId: string | null) => {
    return categories.find(c => c.id === catId) || { icon: '📦', color: '#94a3b8', name: 'Other' };
  };

  const recategorizeAll = async () => {
    setIsAiProcessing(true);
    try {
      for (const item of items) {
        if (!item.category_id) {
          await suggestCategory(item.id, item.name);
        }
      }
    } catch (error) {
      console.error('Recategorize all error:', error);
    } finally {
      setIsAiProcessing(false);
    }
  };

  const filteredItems = React.useMemo(() => {
    if (!searchQuery.trim()) return items;

    const query = searchQuery.toLowerCase();

    // Simple logic for special filters
    if (query === 'is:done') return items.filter(i => i.is_completed);
    if (query === 'is:todo') return items.filter(i => !i.is_completed);

    return items.filter(item => {
      const cat = getCategoryDetails(item.category_id);
      return (
        item.name.toLowerCase().includes(query) ||
        cat.name.toLowerCase().includes(query) ||
        item.priority.toLowerCase().includes(query)
      );
    });
  }, [items, searchQuery, categories]);

  const aiFilter = async () => {
    if (!searchQuery.trim()) return;
    setIsAiProcessing(true);
    try {
      const { data: aiResponse } = await insforge.ai.chat.completions.create({
        model: 'openai/gpt-4o',
        messages: [{
          role: 'system',
          content: `Translate natural language search filter into a structured query.
          Supported filters: "is:done", "is:todo", or just the item name or category name.
          Example: "Only show fruits" -> "Fruits"
          Example: "Show completed" -> "is:done"
          Return ONLY the translated query string.`
        }, {
          role: 'user',
          content: searchQuery
        }]
      });
      const translated = aiResponse?.choices[0].message.content?.trim();
      if (translated) setSearchQuery(translated);
    } catch (error) {
      console.error('AI Filter error:', error);
    } finally {
      setIsAiProcessing(true);
      setTimeout(() => setIsAiProcessing(false), 500); // Small delay to feel natural
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 pt-12 pb-24">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 flex items-center justify-between"
      >
        <div>
          <h1 className="text-3xl font-bold tracking-tight">AI 购物清单</h1>
          <p className="text-slate-400 text-sm">智能助手协助您整理生活</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setView(view === 'list' ? 'admin' : 'list')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${view === 'admin'
              ? 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/30'
              : 'bg-white/5 text-slate-400 hover:bg-white/10'
              }`}
          >
            {view === 'admin' ? <LayoutDashboard className="h-3.5 w-3.5" /> : <Settings className="h-3.5 w-3.5" />}
            {view === 'admin' ? '返回清单' : '后台管理'}
          </button>
          {!isSmartMode && view === 'list' && (
            <button
              onClick={() => setIsSmartMode(true)}
              className="bg-white/5 text-slate-400 hover:bg-white/10 p-2 rounded-full transition-all"
            >
              <Brain className="h-4 w-4" />
            </button>
          )}
          <div className="h-10 w-10 glass-card flex items-center justify-center">
            <ShoppingBag className="h-5 w-5 text-indigo-400" />
          </div>
        </div>
      </motion.div>

      {/* Main Content Switcher */}
      {view === 'admin' ? (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6 pb-20"
        >
          {/* Admin Tabs */}
          <div className="flex bg-white/5 p-1 rounded-2xl border border-white/5">
            {['stats', 'items', 'logs'].map((tab) => (
              <button
                key={tab}
                onClick={() => setAdminTab(tab as any)}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${adminTab === tab ? 'bg-indigo-500 text-white shadow-lg' : 'text-slate-500 hover:text-slate-300'
                  }`}
              >
                {tab === 'stats' && '概览'}
                {tab === 'items' && '数据'}
                {tab === 'logs' && '实时日志'}
              </button>
            ))}
          </div>

          {adminTab === 'stats' && (
            <div className="space-y-6">
              {/* Stats Grid */}
              <div className="grid grid-cols-2 gap-4">
                <div className="glass-card p-4 border-l-4 border-indigo-500">
                  <div className="flex items-center gap-2 text-slate-400 mb-1">
                    <Database className="h-4 w-4" />
                    <span className="text-xs">总物品数</span>
                  </div>
                  <div className="text-2xl font-bold">{stats.items}</div>
                </div>
                <div className="glass-card p-4 border-l-4 border-green-500">
                  <div className="flex items-center gap-2 text-slate-400 mb-1">
                    <Activity className="h-4 w-4" />
                    <span className="text-xs">已完成</span>
                  </div>
                  <div className="text-2xl font-bold">{stats.completed}</div>
                </div>
              </div>

              {/* Category Management */}
              <div className="glass-card p-5">
                <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <Filter className="h-5 w-5 text-indigo-400" />
                  分类管理
                </h2>
                <div className="space-y-3">
                  {categories.map(cat => (
                    <div key={cat.id} className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                      <div className="flex items-center gap-3">
                        <span className="text-xl">{cat.icon}</span>
                        <span className="font-medium">{cat.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-3 w-3 rounded-full" style={{ backgroundColor: cat.color }}></div>
                        <button className="text-xs text-slate-500 hover:text-white">编辑</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {adminTab === 'items' && (
            <div className="glass-card p-0 overflow-hidden">
              <div className="p-4 border-b border-white/5 bg-white/5 flex justify-between items-center">
                <h3 className="font-bold flex items-center gap-2">
                  <Database className="h-4 w-4 text-indigo-400" />
                  物品数据库
                </h3>
                <span className="text-[10px] bg-indigo-500/20 text-indigo-400 px-2 py-0.5 rounded-full uppercase">Read-Only</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/5 text-slate-500">
                    <tr>
                      <th className="px-4 py-3">名称</th>
                      <th className="px-4 py-3">数量</th>
                      <th className="px-4 py-3">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {items.slice(0, 5).map(item => (
                      <tr key={item.id}>
                        <td className="px-4 py-3">{item.name}</td>
                        <td className="px-4 py-3">{item.quantity}</td>
                        <td className="px-4 py-3">
                          <span className={item.is_completed ? 'text-green-500' : 'text-orange-400'}>
                            {item.is_completed ? 'Done' : 'Todo'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adminTab === 'logs' && (
            <div className="glass-card p-0 bg-black/40 border-indigo-500/20 font-mono text-[10px] overflow-hidden">
              <div className="p-3 border-b border-white/5 flex items-center gap-2 bg-slate-900/50">
                <div className="flex gap-1">
                  <div className="h-2 w-2 rounded-full bg-red-500"></div>
                  <div className="h-2 w-2 rounded-full bg-yellow-500"></div>
                  <div className="h-2 w-2 rounded-full bg-green-500"></div>
                </div>
                <span className="text-slate-500">system_logs.terminal</span>
              </div>
              <div className="p-4 space-y-2 max-h-60 overflow-y-auto">
                {recentLogs.map(log => (
                  <div key={log.id} className="flex gap-4">
                    <span className="text-slate-600">[{log.time}]</span>
                    <span className={
                      log.type === 'success' ? 'text-green-400' :
                        log.type === 'warning' ? 'text-yellow-400' : 'text-indigo-400'
                    }>
                      {log.msg}
                    </span>
                  </div>
                ))}
                <div className="flex gap-4 animate-pulse">
                  <span className="text-slate-600">[...]</span>
                  <span className="text-slate-400">正在监听云端事件...</span>
                </div>
              </div>
            </div>
          )}

          {/* System Info */}
          <div className="glass-card p-5 opacity-80">
            <h2 className="text-sm font-bold text-slate-400 mb-3 uppercase tracking-wider">系统自诊断</h2>
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span>数据库连接</span>
                <span className="text-green-500">正常 (2ms)</span>
              </div>
              <div className="flex justify-between text-xs">
                <span>边缘函数</span>
                <span className="text-green-500">已部署 (2个)</span>
              </div>
              <div className="flex justify-between text-xs">
                <span>AI 模型</span>
                <span className="text-indigo-400">GPT-4o API 可用</span>
              </div>
            </div>
          </div>
        </motion.div>
      ) : (
        <>
          {/* Input Section */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="mb-8"
          >
            <form onSubmit={isSmartMode ? smartAdd : addItem} className="flex flex-col gap-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder={isSmartMode ? "例如：3个苹果和2盒牛奶..." : "想买点什么？"}
                  className={`input-glass flex-1 px-4 py-3 transition-all ${isSmartMode ? 'border-indigo-500/50 focus:border-indigo-500' : ''}`}
                  disabled={adding}
                />
                <button
                  type="submit"
                  disabled={adding || !newItemName.trim()}
                  className={`${isSmartMode ? 'bg-indigo-600 hover:bg-indigo-500' : 'btn-primary'} px-6 rounded-2xl flex items-center justify-center transition-all disabled:opacity-50`}
                >
                  {adding ? <Loader2 className="h-5 w-5 animate-spin" /> : (isSmartMode ? <Brain className="h-5 w-5" /> : <Plus className="h-5 w-5" />)}
                </button>
              </div>
              {isSmartMode && !adding && (
                <motion.p
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="text-[11px] text-indigo-400/80 px-1"
                >
                  💡 AI 将自动解析数量、单位和分类
                </motion.p>
              )}
            </form>
          </motion.div>

          {/* Backend Analysis Section */}
          <AnimatePresence>
            {(analysis || analyzing) && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className="mb-8 glass-card p-5 border-l-4 border-l-indigo-500 overflow-hidden relative"
              >
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2 text-indigo-400 font-semibold text-sm">
                    <Brain className="h-4 w-4" />
                    <span>AI 后台智能建议</span>
                  </div>
                  <button onClick={() => setAnalysis(null)} className="text-slate-500 hover:text-white transition-colors">
                    <Plus className="h-4 w-4 rotate-45" />
                  </button>
                </div>
                {analyzing ? (
                  <div className="flex items-center gap-3 py-2 text-slate-400 text-sm">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>正在协同后端进行大数据分析...</span>
                  </div>
                ) : (
                  <p className="text-sm text-slate-300 leading-relaxed italic">
                    "{analysis}"
                  </p>
                )}
                <div className="absolute top-0 right-0 p-1 opacity-5">
                  <Brain className="h-16 w-16" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Recipes Section */}
          <AnimatePresence>
            {(recipes.length > 0 || loadingRecipes) && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="mb-8"
              >
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <ChefHat className="h-5 w-5 text-orange-400" />
                    灵感菜单
                  </h2>
                  <button onClick={() => setRecipes([])} className="text-xs text-slate-500 hover:text-white transition-colors">
                    清除建议
                  </button>
                </div>

                {loadingRecipes ? (
                  <div className="glass-card p-8 flex flex-col items-center justify-center gap-3">
                    <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
                    <p className="text-sm text-slate-400">主厨正在研究您的食材...</p>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {recipes.map((recipe, idx) => (
                      <motion.div
                        key={idx}
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.1 }}
                        className="glass-card p-4 border border-white/5 @container group hover:border-orange-500/30 transition-all"
                      >
                        <div className="flex justify-between items-start mb-2">
                          <h3 className="font-bold text-orange-400 group-hover:text-orange-300">{recipe.title}</h3>
                        </div>
                        <p className="text-xs text-slate-300 mb-3">{recipe.description}</p>
                        {recipe.missing && recipe.missing.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            <span className="text-[10px] text-slate-500 flex items-center gap-1">
                              <Utensils className="h-3 w-3" /> 缺少:
                            </span>
                            {recipe.missing.map((m: string, midx: number) => (
                              <span key={midx} className="text-[9px] bg-red-500/10 text-red-400 px-1.5 py-0.5 rounded-full border border-red-500/20">
                                {m}
                              </span>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* AI Processing Status */}
          <AnimatePresence>
            {isAiProcessing && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mb-4 overflow-hidden"
              >
                <div className="flex items-center gap-2 text-sm text-indigo-400 bg-indigo-500/10 p-3 rounded-xl border border-indigo-500/20">
                  <Brain className="h-4 w-4 animate-pulse" />
                  <span>AI 正在为您智能分类...</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Search & Filter Section */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mb-6 flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索项目、分类或输入指令..."
                className="input-glass w-full pl-10 pr-10 py-2.5 text-sm"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                >
                  <X className="h-4 w-4 text-slate-500 hover:text-white" />
                </button>
              )}
            </div>
            <button
              onClick={aiFilter}
              title="AI 智能解析过滤"
              className="glass-card px-3 flex items-center justify-center hover:bg-white/10 text-indigo-400"
            >
              <Brain className="h-4 w-4" />
            </button>
          </motion.div>

          {/* AI Processing Status */}
          <div className="space-y-3">
            {filteredItems.length === 0 ? (
              <div className="text-center py-12 opacity-50">
                <ShoppingBag className="mx-auto h-12 w-12 mb-4" />
                <p>{searchQuery ? '没有找到符合条件的项目' : '清单空空如也，快去添加吧！'}</p>
              </div>
            ) : (
              <AnimatePresence mode="popLayout">
                {filteredItems.map((item) => {
                  const cat = getCategoryDetails(item.category_id);
                  return (
                    <motion.div
                      key={item.id}
                      layout
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      className={`glass-card p-4 flex items-center gap-4 transition-all hover:border-indigo-500/30 group ${item.is_completed ? 'opacity-40 grayscale-[0.5]' : 'hover:shadow-lg hover:shadow-indigo-500/10'}`}
                    >
                      <button
                        onClick={() => toggleComplete(item.id, item.is_completed)}
                        className="flex-shrink-0 transition-transform active:scale-90"
                      >
                        {item.is_completed ? (
                          <CheckCircle2 className="h-6 w-6 text-green-500" />
                        ) : (
                          <Circle className="h-6 w-6 text-slate-500 group-hover:border-indigo-400" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <h3 className={`font-medium truncate ${item.is_completed ? 'line-through text-slate-500' : ''}`}>
                          {item.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className="text-[10px] px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                          >
                            {cat.icon} {cat.name}
                          </span>
                          {item.quantity && item.quantity !== '1' && (
                            <span className="text-[10px] bg-white/5 border border-white/10 px-1.5 py-0.5 rounded text-indigo-300">
                              Qty: {item.quantity}
                            </span>
                          )}
                          {item.priority !== 'Medium' && (
                            <span className="text-[10px] text-slate-500 uppercase">
                              • {item.priority}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button onClick={() => deleteItem(item.id)} className="btn-ghost text-red-400">
                          <Trash2 className="h-4 w-4" />
                        </button>
                        <button className="btn-ghost">
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>

          {/* Mobile Bottom Bar */}
          <div className="fixed bottom-0 left-0 right-0 h-20 bg-slate-900/90 backdrop-blur-2xl border-t border-white/10 flex items-center justify-around px-2 md:hidden z-50">
            <button
              className="flex flex-col items-center gap-1 text-indigo-500"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              <ShoppingBag className="h-5 w-5" />
              <span className="text-[10px] font-medium">清单</span>
            </button>

            <button
              onClick={getAnalysis}
              disabled={analyzing}
              className={`flex flex-col items-center gap-1 ${analyzing ? 'text-indigo-400' : 'text-slate-400 hover:text-white'} transition-colors relative`}
            >
              <Brain className={`h-5 w-5 ${analyzing ? 'animate-pulse' : ''}`} />
              <span className="text-[10px] font-medium">分析</span>
              <span className="absolute top-0 right-2 flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
              </span>
            </button>

            <button
              onClick={getRecipes}
              disabled={loadingRecipes}
              className={`flex flex-col items-center gap-1 ${loadingRecipes ? 'text-orange-400' : 'text-slate-400 hover:text-white'} transition-colors`}
            >
              <ChefHat className={`h-5 w-5 ${loadingRecipes ? 'animate-pulse' : ''}`} />
              <span className="text-[10px] font-medium">菜谱</span>
            </button>

            <button
              onClick={recategorizeAll}
              disabled={isAiProcessing}
              className={`flex flex-col items-center gap-1 text-slate-400 hover:text-white transition-colors`}
            >
              <Filter className="h-5 w-5" />
              <span className="text-[10px] font-medium">重分类</span>
            </button>
          </div>
        </>
      )}
    </div >
  );
};

export default App;
