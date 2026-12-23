using System;
using System.IO;
using System.Text;
using System.Speech.Recognition;
using System.Speech.Synthesis;
using System.Threading;
using System.Globalization;
using System.Collections.Generic;

// 本地按键说话。工作进程只在按键期间打开输入设备，不保存真人录音。
public static class PlaySpeech
{
    static readonly string[] Samples = {"把这扇门加宽三十厘米", "再宽二十厘米", "撤回", "把眼前的楼梯换成两米宽的坡道"};
    static readonly CultureInfo Chinese = new CultureInfo("zh-CN");

    static void LoadCommands(SpeechRecognitionEngine rec)
    {
        var phrases = new List<string>(Samples);
        phrases.AddRange(new string[]{"撤回刚才那次","撤销","撤销上一步","再往前延长一米","再延长一米","再延长两米","再延长三米","再延长五十厘米"});
        foreach (var cm in new string[]{"十","二十","三十","四十","五十","六十","八十","一百"})
            foreach (var prefix in new string[]{"门加宽","把门加宽","把这扇门加宽","把这个门洞加宽","门洞加宽","再宽","再加宽"})
                phrases.Add(prefix+cm+"厘米");
        foreach (var width in new string[]{"一米","两米","三米","四米","五米","六米"})
            foreach (var prefix in new string[]{"楼梯换成","楼梯改成","把楼梯换成","把这个楼梯换成","把眼前的楼梯换成","把面前的楼梯改成","把我面前这个楼梯换成一个"})
                phrases.Add(prefix+width+"宽的坡道");
        var choices = new Choices(phrases.ToArray());
        var builder = new GrammarBuilder {Culture=Chinese};
        builder.Append(choices);
        var cmd = new Grammar(builder) {Name="command",Priority=12};
        rec.LoadGrammar(cmd);
        try {rec.LoadGrammar(new DictationGrammar {Name="feedback"});} catch (InvalidOperationException) {}
    }

    static void Reply(RecognitionResult r)
    {
        if (r == null) { Console.WriteLine("unclear"); return; }
        Console.WriteLine("{0}\t{1:F3}\t{2}", r.Grammar.Name,
            r.Confidence.ToString("F3",CultureInfo.InvariantCulture),r.Text.Replace("\n"," ").Replace("\r"," "));
    }

    public static void Run(string testFolder)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        using (var rec = new SpeechRecognitionEngine(Chinese))
        {
            LoadCommands(rec);
            if (!String.IsNullOrEmpty(testFolder))
            {
                using(var synth = new SpeechSynthesizer())
                {
                    synth.SelectVoiceByHints(VoiceGender.Female,VoiceAge.Adult,0,Chinese);
                    foreach (var phrase in Samples)
                    {
                        using (var wave = new MemoryStream())
                        {
                            synth.SetOutputToWaveStream(wave);
                            synth.Speak(phrase);
                            synth.SetOutputToNull();
                            wave.Position=0;
                            rec.SetInputToWaveStream(wave);
                            Reply(rec.Recognize(TimeSpan.FromSeconds(5)));
                            rec.SetInputToNull();
                        }
                    }
                }
                return;
            }
            var done = new ManualResetEvent(false);
            var results = new List<RecognitionResult>();
            rec.SpeechRecognized += delegate(object sender, SpeechRecognizedEventArgs e) { results.Add(e.Result); };
            rec.RecognizeCompleted += delegate { done.Set(); };
            Console.WriteLine("ready");
            string line, ticket="";
            bool active=false;
            while ((line=Console.ReadLine())!=null && line!="quit")
            {
                try
                {
                    if (line.StartsWith("start ") && !active)
                    {
                        ticket=line.Substring(6);
                        results.Clear();
                        done.Reset();
                        rec.SetInputToDefaultAudioDevice();
                        rec.RecognizeAsync(RecognizeMode.Multiple);
                        active=true;
                        Console.WriteLine(ticket+"\trecording");
                    }
                    else if (active && (line=="stop" || line=="cancel"))
                    {
                        if (line=="cancel") rec.RecognizeAsyncCancel();
                        else rec.RecognizeAsyncStop();
                        if(!done.WaitOne(3000)) {Console.WriteLine("error");return;}
                        rec.SetInputToNull();
                        active=false;
                        Console.Write(ticket+"\t");
                        if (line=="stop") Reply(results.Count==1 ? results[0] : null);
                        else Console.WriteLine("cancelled");
                    }
                }
                catch (Exception) {Console.WriteLine("error");return;}
            }
            if(active) rec.RecognizeAsyncCancel();
        }
    }
}
