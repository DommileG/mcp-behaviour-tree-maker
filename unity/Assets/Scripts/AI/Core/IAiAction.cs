namespace Msm.Unity.AI.Core
{
    public interface IAiAction
    {
        string Id { get; }

        void OnEnter(AiContext context);

        AiActionStatus Tick(AiContext context, float deltaTime);

        void OnExit(AiContext context);
    }
}
