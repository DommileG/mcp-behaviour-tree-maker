namespace Msm.Unity.AI.Core
{
    public interface IAiCondition
    {
        string Id { get; }

        bool Evaluate(AiContext context);
    }
}
