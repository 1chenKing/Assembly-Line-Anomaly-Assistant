# 装配线异常处理助手

一个面向汽车零部件装配线场景的异常处理原型，目标是把 `故障输入 -> 知识检索 -> 历史分析 -> 风险判断 -> 处理建议` 这一整条流程打通。

## 实现的流程

###### 前期数据库构建

* 1.本地虚拟产线数据（测试用）
* 2.调用qwen的embedding模型对数据进行向量化
* 3.将向量化数据存储到chromaDB数据库

###### 实际工作流程

* 1\.用户输入非结构化文本数据及故障代码
* 2\.根据故障代码查询embedding数据库的存储数据
* 3\.用户输入与查询数据中有关的手册均返回给llm
* 4\.调用qwen api并设置prompt
* 5\.返回结果
* 6.\*pandas实现数据分析功能
* 7.fast api模拟接口，并用ngrok发布
* 8.\*可在dify工作流中调用HTTP接口
* 9\.前端页面展示上述功能

## 页面

* `/` 诊断工作台
* `/dashboard` 历史分析看板

## 接口

* `POST /diagnose`
* `GET /query`
* `GET /stats`
* `GET /health`
* `GET /analytics/trends`
* `GET /analytics/records`

## 当前阶段

学习阶段的可运行原型
目前使用的是本地知识库、CSV 历史数据和 FastAPI 模拟接口。

## 技术栈

* FastAPI
* ChromaDB
* Pandas
* Requests
* HTML / CSS / JavaScript

## 运行方式

```powershell
pip install chromadb fastapi uvicorn pandas requests python-dotenv
python -m uvicorn main:app --reload
```

然后打开：

* `http://127.0.0.1:8000/`
* `http://127.0.0.1:8000/dashboard`

