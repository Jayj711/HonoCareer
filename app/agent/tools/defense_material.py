"""Material-backed prompts; the model receives these as untrusted reference data."""
def questions(context,stage):
    content=[m['parsedContent'] for m in context.get('materials',[])]
    candidates=[q for m in content for q in m.get('possibleQuestions',[])]
    defaults={'presentation':['请概括研究问题、研究方法与主要成果。'],
              'questioning':['为什么选择这一研究方法？与替代方法相比有哪些优势和局限？','你的实验或案例结果如何支持结论？','如果改变关键假设，你的结论是否仍然成立？'],
              'summary':['请总结课题贡献、当前局限与下一步工作。'],
              'review':['请总结本次答辩中的收获。']}
    texts=(candidates if stage=='questioning' else [])+defaults.get(stage,['请介绍课题背景。'])
    return [{'questionId':f'defense:{stage}:{i}','question':q} for i,q in enumerate(texts[:10])]
