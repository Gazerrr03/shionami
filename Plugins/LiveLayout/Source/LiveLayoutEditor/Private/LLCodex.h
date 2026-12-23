#pragma once
#include "CoreMinimal.h"

class FLLSession;
class SEditableTextBox;

/** 每个工程独立保存调用偏好。本机对话记录按关卡分开。 */
struct FLLCodex
{
    FString Model,Effort=TEXT("low"),LastDefault,Note,Draft,Question;
    TArray<FString> Choices;
    bool bOpen=false,bContext=false;
    /** 选择器贴在输入框上方，用户始终能看到本次要发送的文字。 */
    enum class EPicker : uint8 { None, Model, Effort, Budget, More };
    EPicker Picker=EPicker::None;
    bool Picking() const {return Picker!=EPicker::None;}
    void Pick(FLLSession& Owner,EPicker Choice);
    void ReturnFocus(FLLSession& Owner);
    static bool DeleteText(const FString& Text);
    void PreviewDelete(FLLSession& Owner,bool bPlay,const FString& Text=FString());
    TSharedRef<SWidget> Compose(FLLSession& Owner,TSharedRef<SEditableTextBox> Input,bool bPlay);
    TSharedRef<SWidget> WithPicker(FLLSession& Owner,TSharedRef<SWidget> Content);
    /** 试跑可在发出请求后恢复移动。所有交互式提案均等待用户总确认。 */
    bool bReturnToPlay=true;
    TSharedRef<SWidget> ReviewPanel(FLLSession& Owner,bool bPlay);
    TSharedRef<SWidget> Actions(FLLSession& Owner,bool bPlay);
    int32 Budget=30;
    struct FTurn
    {
        FString Id,Time,Prompt,Reply,State,Model;
        bool bTrial=false;
    };
    TArray<FTurn> History;
    FString HistoryFile;
    int32 Revision=0;
    void LoadHistory(FLLSession& Owner);
    void SaveHistory();
    void ClearHistory(FLLSession& Owner);
    void LogTurn(FLLSession& Owner,struct FLLAgent& Agent,bool bStart=false);
    TSharedRef<SWidget> Transcript(TSharedRef<SWidget> Detail);
    TWeakPtr<SEditableTextBox> EditorEntry,FieldEntry;
    void Load(FLLSession& Owner);
    void Save(FLLSession& Owner);
    FString Caption() const;
    void Show(FLLSession& Owner);
    void Hide(FLLSession& Owner);
    void Submit(FLLSession& Owner);
    void SubmitRun(FLLSession& Owner);
    void Tick(FLLSession& Owner);
    TSharedRef<SWidget> Panel(FLLSession& Owner);
};
