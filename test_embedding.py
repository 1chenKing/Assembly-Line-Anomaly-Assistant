import os
import chromadb
from build_kb import QwenEmbeddingFunction, CHROMA_PATH, COLLECTION_NAME

client = chromadb.PersistentClient(path=CHROMA_PATH)
collection = client.get_collection(
    name=COLLECTION_NAME,
    embedding_function=QwenEmbeddingFunction()
)
print(f"✅ 知识库已加载: {collection.count()} 条记录\n")

# (工人的大白话, 预期匹配的故障代码)
TEST_CASES = [
    ("冲压机电机烫得不行，都85度了", "E2045"),
    ("油压掉到10了，设备没劲", "E1001"),
    ("皮带老是往一边歪，都磨机架了", "E4012"),
    ("气缸动作特别慢，跟不上节拍", "E1005"),
    ("屏幕花屏了，按什么都没反应", "E8022"),
    ("传感器信号时有时无，PLC老是报错", "E3050"),
    ("空压机气压不够，工具转不动", "E5020"),
    ("传送带打滑，电机在转带子不动", "E9030"),
]

passed = 0
for query, expected in TEST_CASES:
    results = collection.query(query_texts=[query], n_results=3)

    # 取最相似的一条
    top_id = results["ids"][0][0]
    top_meta = results["metadatas"][0][0]
    top_distance = results["distances"][0][0]
    top_text = results["documents"][0][0]

    # 判断是否命中
    hit = top_meta["fault_code"] == expected
    if hit:
        passed += 1

    mark = "✅" if hit else "❌"
    print(f"{mark} 问:「{query}」")
    print(f"   匹配到: {top_meta['fault_code']} [{top_meta['system']}] (距离 {top_distance:.4f})")
    print(f"   文档片段: {top_text[:60]}...")
    if not hit:
        print(f"   ⚠️ 预期是 {expected}，看看第二、三名:")
        for i in range(1, 3):
            print(f"      第{i+1}名: {results['metadatas'][0][i]['fault_code']} (距离 {results['distances'][0][i]:.4f})")
    print()

print("=" * 60)
print(f"🏆 测试结果: {passed}/{len(TEST_CASES)} 命中")
print("=" * 60)
