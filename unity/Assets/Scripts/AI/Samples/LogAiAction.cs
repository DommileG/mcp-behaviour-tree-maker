using Msm.Unity.AI.Core;
using UnityEngine;

namespace Msm.Unity.AI.Samples
{
    public sealed class LogAiAction : MonoBehaviour, IAiAction
    {
        [SerializeField] private string id = "patrol_move";
        [SerializeField] private bool completeImmediately;

        public string Id
        {
            get { return id; }
        }

        public void OnEnter(AiContext context)
        {
            Debug.LogFormat(this, "Action Enter：{0}", id);
        }

        public AiActionStatus Tick(AiContext context, float deltaTime)
        {
            Debug.LogFormat(this, "Action Tick：{0}", id);
            return completeImmediately ? AiActionStatus.Success : AiActionStatus.Running;
        }

        public void OnExit(AiContext context)
        {
            Debug.LogFormat(this, "Action Exit：{0}", id);
        }
    }
}
