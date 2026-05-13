using UnityEngine;

namespace Enemy.Spider
{
    public partial class SpiderStateMachine
    {
        private void EnterWaitTwoSeconds()
        {
        }

        private void TickWaitTwoSeconds(float deltaTime)
        {
            // StateElapsedSeconds is owned by the generated flow layer.
        }

        private void ExitWaitTwoSeconds()
        {
        }

        private bool CanWaitTwoSecondsToMoveChoice()
        {
            if (Attribute == null || Attribute.CurrentPlayer == null)
                return false;

            return StateElapsedSeconds >= Attribute.WaitTime;
        }
    }
}
