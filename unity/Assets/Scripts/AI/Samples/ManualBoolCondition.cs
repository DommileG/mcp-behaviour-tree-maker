using Msm.Unity.AI.Core;
using UnityEngine;

namespace Msm.Unity.AI.Samples
{
    public sealed class ManualBoolCondition : MonoBehaviour, IAiCondition
    {
        [SerializeField] private string id = "enemy_visible";
        [SerializeField] private bool value;

        public string Id
        {
            get { return id; }
        }

        public bool Evaluate(AiContext context)
        {
            return value;
        }
    }
}
